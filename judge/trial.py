"""A small hosted trial on Modal. The graphics card is off until someone asks and goes off again after five quiet minutes.

  modal deploy trial.py            put it online
  python trial.py invite NAME      make an address for one person. It is printed once and works after the next deploy
  python trial.py remove NAME      take it back, also from the next deploy
  python trial.py spent            hours used
  modal app stop dross-judge       switch everything off

Before the first deploy: make a proxy token (`modal workspace proxy-tokens create`, then `allow` it for the environment) and save
it with the first people in the secret `dross-judge-gate` as CARD_KEY, CARD_SECRET and PEOPLE={}.

Modal passes requests to servers like these straight through and doesn't store them. The weights are in the volume
`dross-judge`, in gemma, gemma-base, qwen and qwen-base, with the small `kernels-community` files both models load in hub."""

import json
import os
import sys
import time
from pathlib import Path

import modal

HERE = Path(__file__).parent
HOURS_A_DAY, HOURS_IN_ALL = 4, 20
MODELS = [
    dict(adapter="/weights/gemma", base="/weights/gemma-base", reads="context", center=-0.6875, scale=1.8736),
    dict(adapter="/weights/qwen", base="/weights/qwen-base", reads="text", center=-0.8438, scale=1.9926),
]
FILES = ("service", "model", "posts", "prompts", "seen_format")

app = modal.App("dross-judge", tags={"project": "dross"})
weights = modal.Volume.from_name("dross-judge")
hours = modal.Volume.from_name("dross-judge-hours", create_if_missing=True)

slim = modal.Image.debian_slim(python_version="3.12")
heavy = slim.apt_install("gcc", "libc6-dev", "libgomp1")
light = slim.uv_pip_install("uvicorn==0.58.0", "aiohttp==3.13.2")
if modal.is_local():
    heavy = heavy.pip_install_from_requirements(str(HERE / "requirements.txt"))
    for name in FILES:
        heavy = heavy.add_local_file(HERE / f"{name}.py", f"/root/{name}.py")
    for name in ("service", "posts", "gate"):
        light = light.add_local_file(HERE / f"{name}.py", f"/root/{name}.py")


def used(folder="/hours"):
    """Seconds the graphics card was on: today (UTC) and in all. Each start has its own file."""
    today, total = 0, 0
    for file in Path(folder).glob("*.json"):
        seconds = json.loads(file.read_text())["seconds"]
        total += seconds
        today += seconds if file.name.startswith(time.strftime("%Y-%m-%d", time.gmtime())) else 0
    return today, total


@app.server(
    image=heavy,
    gpu="H200",
    cpu=4,
    memory=32768,
    port=8080,
    max_containers=1,
    startup_timeout=1200,
    scaledown_window=300,
    exit_grace_period=10,
    volumes={"/weights": weights.with_mount_options(read_only=True), "/hours": hours},
    env={"MODELS": json.dumps(MODELS), "HF_HUB_OFFLINE": "1", "HF_HUB_CACHE": "/weights/hub", "RATE": "200", "BURST": "2000"},
)
class Card:
    @modal.enter()
    def start(self):
        import subprocess
        import threading

        self.began = time.time()
        self.file = Path("/hours", time.strftime("%Y-%m-%dT%H%M%S.json", time.gmtime()))
        self.note()
        self.process = subprocess.Popen([sys.executable, "/root/service.py"], cwd="/root")
        threading.Thread(target=self.watch, daemon=True).start()

    def note(self):
        self.file.write_text(json.dumps({"seconds": round(time.time() - self.began)}))
        hours.commit()

    def watch(self):
        """Counts the hours, and ends a server that can't answer any more so that Modal starts a new one."""
        import urllib.request

        ready = False
        try:
            while self.process.poll() is None:
                time.sleep(30)
                self.note()
                try:
                    urllib.request.urlopen("http://127.0.0.1:8080/health", timeout=10).close()
                    if not ready:
                        print(f"ready after {time.time() - self.began:.0f} s at most", flush=True)
                    ready = True
                except OSError:
                    if ready:
                        break
        finally:
            # Without this an idle graphics card would stay on until the start times out.
            self.process.kill()
            print("the server ended, so this machine ends too", flush=True)
            os._exit(1)

    @modal.exit()
    def stop(self):
        self.note()
        self.process.terminate()


@app.server(
    image=light,
    cpu=0.25,
    memory=512,
    port=8000,
    max_containers=1,
    startup_timeout=60,
    scaledown_window=1200,
    unauthenticated=True,
    volumes={"/hours": hours.with_mount_options(read_only=True)},
    # PEOPLE is {sha256 of a key: name}. CARD_KEY and CARD_SECRET are a Modal proxy token.
    secrets=[modal.Secret.from_name("dross-judge-gate")],
)
class Door:
    @modal.enter()
    def start(self):
        import threading

        import uvicorn

        from gate import Gate

        card = Card.get_url()
        state = {"checked": 0.0, "room": False, "session": None}

        async def allowed():
            if time.monotonic() - state["checked"] > 60:
                await hours.reload.aio()
                today, total = used()
                state.update(checked=time.monotonic(), room=today < HOURS_A_DAY * 3600 and total < HOURS_IN_ALL * 3600)
            return state["room"]

        async def ask(body):
            import aiohttp

            state["session"] = state["session"] or aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20))
            headers = {
                "content-type": "application/json",
                "modal-key": os.environ["CARD_KEY"],
                "modal-secret": os.environ["CARD_SECRET"],
            }
            async with state["session"].post(card + "/v1/score", data=body, headers=headers) as answer:
                if answer.status in (200, 400, 413):
                    return answer.status, await answer.read()
                # A sleeping card answers 503, and being asked wakes it. Anything else is a mistake of ours.
                if answer.status != 503:
                    print(f"gate: the card answered {answer.status}", flush=True)
                return 503, b"{}"

        gate = Gate(json.loads(os.environ["PEOPLE"]), ask, allowed)
        # The address holds the person's key, so no access log.
        server = uvicorn.Server(uvicorn.Config(gate, host="0.0.0.0", port=8000, access_log=False, log_level="critical", lifespan="off", ws="none", limit_concurrency=64))
        threading.Thread(target=server.run, daemon=True).start()


def command(what="", name=""):
    from hashlib import sha256
    from secrets import token_urlsafe

    # Modal shows nobody a saved secret again, so this computer keeps who has a key. It holds no keys.
    book = Path.home() / ".config/dross/judge-people.json"
    people = json.loads(book.read_text()) if book.exists() else {}
    if what == "spent":
        seconds = [json.loads(b"".join(hours.read_file(f.path)))["seconds"] for f in hours.listdir("/") if f.path.endswith(".json")]
        return print(f"{sum(seconds) / 3600:.2f} of {HOURS_IN_ALL} hours, in {len(seconds)} starts")
    if what not in ("invite", "remove") or not name:
        return print(__doc__)
    people = {k: v for k, v in people.items() if v != name}
    key = token_urlsafe(24)
    if what == "invite":
        people[sha256(key.encode()).hexdigest()] = name
    modal.Secret.from_name("dross-judge-gate").update({"PEOPLE": json.dumps(people)})
    book.parent.mkdir(parents=True, exist_ok=True)
    book.write_text(json.dumps(people, indent=1))
    if what == "invite":
        print(f"{modal.Server.from_name('dross-judge', 'Door').get_url()}/{key}")


if __name__ == "__main__":
    command(*sys.argv[1:])
