"""One ASGI process, one event loop, one serial inference worker."""

import asyncio
import json
import math
import os
import secrets
import time
import traceback
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from posts import TooLarge, key_for, prepare, unique_object

MAX_BODY = 128 * 1024
MAX_LIST = 64


@dataclass(frozen=True)
class Settings:
    batch: int = 128
    wait_ms: float = 4
    pending: int = 1024
    cache: int = 50000
    ttl: float = 600
    burst: int = 128
    rate: float = 8
    clients: int = 8192
    deadline: float = 30

    def __post_init__(self):
        if (
            min(
                self.batch,
                self.pending,
                self.burst,
                self.clients,
                self.ttl,
                self.rate,
                self.deadline,
            )
            <= 0
            or min(self.cache, self.wait_ms) < 0
            or not all(math.isfinite(x) for x in vars(self).values())
        ):
            raise ValueError("invalid limits")


class Busy(Exception):
    pass


class Judge:
    def __init__(self, factory, settings=Settings()):
        self.factory = factory
        self.cfg = settings
        self.pool = ThreadPoolExecutor(max_workers=1)
        self.salt = secrets.token_bytes(32)
        self.cache = OrderedDict()
        self.quota = OrderedDict()
        self.active = {}
        self.queue = asyncio.Queue(settings.pending)
        self.worker = None
        self.ready = False

    async def start(self):
        self.model = await asyncio.get_running_loop().run_in_executor(self.pool, self.factory)
        self.worker = asyncio.create_task(self.run())
        self.ready = True

    async def stop(self):
        self.ready = False
        if self.worker:
            self.worker.cancel()
            await asyncio.gather(self.worker, return_exceptions=True)
        self.pool.shutdown(wait=True, cancel_futures=True)
        self.cache.clear()

    def allow(self, addr, cost):
        now = time.monotonic()
        c = self.cfg
        if addr not in self.quota and len(self.quota) >= c.clients:
            _, (_, last) = next(iter(self.quota.items()))
            if now - last < c.burst / c.rate:
                return False
            self.quota.popitem(last=False)
        prev, last = self.quota.pop(addr, (c.burst, now))
        left = min(c.burst, prev + (now - last) * c.rate)
        ok = left >= cost
        self.quota[addr] = (left - cost if ok else left, now)
        return ok

    async def score(self, texts):
        # Admission, cache lookup and single-flight registration are atomic
        # on this event loop. Never put text in the cache or future result.
        now = time.monotonic()
        items = [prepare(t) for t in texts]
        keys = [key_for(t, self.salt) for t in texts]
        hits, missing = {}, {}
        for k, t in zip(keys, items):
            if k in self.cache:
                until, p = self.cache.pop(k)
                if until > now:
                    self.cache[k] = (until, p)
                    hits[k] = p
                    continue
            if k not in self.active:
                missing[k] = t
        if not self.ready or len(missing) + len(self.active) > self.cfg.pending:
            raise Busy
        for k, t in missing.items():
            self.active[k] = asyncio.get_running_loop().create_future()
            self.queue.put_nowait((k, t))
        waits = {k: asyncio.shield(self.active[k]) for k in set(keys) - hits.keys()}
        values = await asyncio.gather(*waits.values())
        if None in values:
            raise Busy
        hits.update(zip(waits, values))
        return [hits[k] for k in keys]

    async def run(self):
        try:
            while True:
                batch = [await self.queue.get()]
                if self.queue.qsize() + 1 < self.cfg.batch:
                    await asyncio.sleep(self.cfg.wait_ms / 1000)
                while len(batch) < self.cfg.batch and not self.queue.empty():
                    batch.append(self.queue.get_nowait())
                if not await self.infer(batch):
                    return
                del batch
        finally:
            self.ready = False
            for future in self.active.values():
                future.set_result(None)
            self.active.clear()
            while not self.queue.empty():
                self.queue.get_nowait()

    async def infer(self, batch):
        try:
            logits = await asyncio.get_running_loop().run_in_executor(
                self.pool, self.model, [t for _, t in batch]
            )
            vals = list(map(float, logits))
            if len(vals) != len(batch) or not all(map(math.isfinite, vals)):
                raise ValueError
        except Exception:
            # Do not log model exceptions: they may contain inputs. Latch
            # unhealthy so an orchestrator can restart after GPU failures.
            self.ready = False
            return False
        expires = time.monotonic() + self.cfg.ttl
        for (k, _), v in zip(batch, vals):
            p = 1 / (1 + math.exp(-max(-700.0, v)))
            if self.cfg.cache:
                self.cache[k] = (expires, p)
                if len(self.cache) > self.cfg.cache:
                    self.cache.popitem(last=False)
            self.active.pop(k).set_result(p)
        return True

    async def route(self, scope, receive):
        if scope["path"] == "/health" and scope["method"] == "GET":
            return (200 if self.ready else 503), {"ready": self.ready}
        if scope["path"] != "/v1/score":
            return 404, {}
        if scope["method"] != "POST":
            return 405, {}
        addr = (scope.get("client") or ("unknown",))[0]
        if not self.allow(addr, 1):
            return 429, {}
        headers = dict(scope["headers"])
        if (
            headers.get(b"content-type", b"").split(b";")[0].strip().lower() != b"application/json"
            or b"content-encoding" in headers
        ):
            return 415, {}
        if int(headers.get(b"content-length", b"0")) > MAX_BODY:
            return 413, {}
        raw = bytearray()
        async with asyncio.timeout(5):
            while True:
                event = await receive()
                if event["type"] != "http.request":
                    return 400, {}
                part = event.get("body", b"")
                if len(raw) + len(part) > MAX_BODY:
                    return 413, {}
                raw.extend(part)
                if not event.get("more_body"):
                    break
        data = json.loads(raw.decode(), object_pairs_hook=unique_object)
        if not isinstance(data, list) or not data:
            return 400, {}
        if len(data) > MAX_LIST:
            return 413, {}
        if not self.allow(addr, len(data) - 1):
            return 429, {}
        async with asyncio.timeout(self.cfg.deadline):
            return 200, {"scores": await self.score(data)}

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            await receive()
            try:
                await self.start()
            except Exception:
                # Startup failures precede any post data and are safe to log.
                traceback.print_exc()
                await send({"type": "lifespan.startup.failed", "message": "model load failed"})
                return
            await send({"type": "lifespan.startup.complete"})
            await receive()
            await self.stop()
            if hasattr(self.model, "close"):
                self.model.close()
            await send({"type": "lifespan.shutdown.complete"})
            return
        if scope["type"] != "http":
            return
        try:
            status, body = await self.route(scope, receive)
        except TooLarge:
            status, body = 413, {}
        except (ValueError, RecursionError):
            status, body = 400, {}
        except Exception:
            status, body = 503, {}
        headers = [(b"content-type", b"application/json"), (b"cache-control", b"no-store")]
        if status in (429, 503):
            headers.append((b"retry-after", b"2"))
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": json.dumps(body).encode()})


def app():
    from model import build

    opts = {
        name: type(default)(os.getenv(name.upper(), default))
        for name, default in vars(Settings()).items()
    }
    return Judge(build, Settings(**opts))


if os.getenv("ENGINE") == "vllm":
    # Register the custom loader in the spawn children too.
    import pooling  # noqa: F401


if __name__ == "__main__":
    import uvicorn

    instance = app()
    if os.getenv("ENGINE") == "vllm":
        # vLLM starts child processes; initialize on the main thread.
        try:
            predictor = instance.factory()
        except Exception:
            raise SystemExit("model load failed") from None
        instance.factory = lambda: predictor
    uvicorn.run(
        instance,
        host="0.0.0.0",
        port=8080,
        lifespan="on",
        access_log=False,
        log_level="critical",
        proxy_headers=False,
        ws="none",
        limit_concurrency=256,
    )
