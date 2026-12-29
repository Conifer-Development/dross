"""Run without a GPU. All test inputs are synthetic."""

import asyncio
import json
import math
import time

from service import MAX_BODY, Judge, Settings


async def call(app, texts=None, *, chunks=None, headers=None, ip="a"):
    if chunks is None:
        chunks = [json.dumps(texts).encode()]
    parts = iter(chunks)
    sent = []

    async def receive():
        part = next(parts)
        return {"type": "http.request", "body": part, "more_body": part is not chunks[-1]}

    async def send(msg):
        sent.append(msg)

    health = texts is None and chunks == [b"null"]
    scope = dict(
        type="http",
        path="/health" if health else "/v1/score",
        method="GET" if health else "POST",
        client=(ip, 123),
        headers=[(b"content-type", b"application/json")] if headers is None else headers,
    )
    await app(scope, receive, send)
    assert (b"cache-control", b"no-store") in sent[0]["headers"]
    return sent[0]["status"], json.loads(sent[1]["body"])


def test_batch_order_privacy():
    calls = []

    def predict(items):
        calls.append(len(items))
        return [len(x) - 1 for x in items]

    async def scenario():
        app = Judge(lambda: predict, Settings(ttl=0.05))
        assert await call(app) == (503, {"ready": False})
        await app.start()
        assert await call(app) == (200, {"ready": True})
        a, b = await asyncio.gather(call(app, ["ab", "c", "ab"]), call(app, ["c", "de"]))
        assert a == (200, {"scores": [1 / (1 + math.exp(-1)), 0.5, 1 / (1 + math.exp(-1))]})
        assert b[1]["scores"] == a[1]["scores"][1:]
        assert calls == [3]
        assert await call(app, ["c", "de"]) == b
        assert calls == [3]
        assert all(
            type(k) is bytes and len(k) == 32 and all(type(x) is float for x in v)
            for k, v in app.cache.items()
        )
        assert not app.active and app.queue.empty()
        await asyncio.sleep(0.06)
        assert await call(app, ["c", "de"]) == b
        assert calls == [3, 2]
        await app.stop()
        assert not app.ready
        assert Judge(lambda: predict).salt != app.salt

    asyncio.run(scenario())


def test_limits():
    async def scenario():
        app = Judge(lambda: lambda xs: [0] * len(xs), Settings(pending=2, rate=0.1, burst=3))
        await app.start()
        for i, bad in enumerate([[], [" "], {}, [2], ["\ud800"]]):
            assert (await call(app, bad, ip=str(i)))[0] == 400
        assert (await call(app, chunks=[b"[", b"0"]))[0] == 400
        assert (await call(app, chunks=[b"x" * MAX_BODY, b"y"]))[0] == 413
        assert (await call(app, ["a"], headers=[]))[0] == 415
        assert (await call(app, ["a"]))[0] == 429
        assert (await call(app, ["a"] * 65, ip="b"))[0] == 413
        assert (await call(app, ["🍎" * 2049], ip="b"))[0] == 413
        assert (await call(app, ["a", "b", "c"], ip="c"))[0] == 503
        assert (await call(app, ["a"] * 3, ip="d"))[0] == 200
        assert (await call(app, ["a"], ip="d"))[0] == 429
        await app.stop()

    asyncio.run(scenario())


def test_failure(caplog, capsys):
    def fail(xs):
        raise ValueError(xs)

    async def scenario():
        for model in (fail, lambda xs: [float("nan")], lambda xs: []):
            app = Judge(lambda: model)
            await app.start()
            assert await call(app, ["private message"]) == (503, {})
            assert not app.ready
            await app.stop()

    asyncio.run(scenario())
    assert "private message" not in str(capsys.readouterr()) + caplog.text


def test_disconnect():
    def slow(xs):
        time.sleep(0.03)
        return [0 for _ in xs]

    async def scenario():
        app = Judge(lambda: slow)
        await app.start()
        a = asyncio.create_task(call(app, ["shared"]))
        b = asyncio.create_task(call(app, ["shared"]))
        await asyncio.sleep(0.01)
        a.cancel()
        assert await b == (200, {"scores": [0.5]})
        assert app.ready and not app.active
        await app.stop()

    asyncio.run(scenario())


def test_lifespan_and_eviction():
    class Model:
        closed = False

        def __call__(self, texts):
            return [0.0] * len(texts)

        def close(self):
            self.closed = True

    async def scenario():
        model = Model()
        app = Judge(lambda: model, Settings(cache=1))
        messages = iter(["startup", "shutdown"])
        sent = []

        async def receive():
            return {"type": "lifespan." + next(messages)}

        async def send(event):
            sent.append(event["type"])
            if event["type"] == "lifespan.startup.complete":
                assert (await call(app, ["one", "two"]))[0] == 200
                assert len(app.cache) == 1

        await app({"type": "lifespan"}, receive, send)
        assert sent == ["lifespan.startup.complete", "lifespan.shutdown.complete"]
        assert not app.ready and not app.cache and model.closed

    asyncio.run(scenario())


def test_timeout_leaves_worker_usable():
    def predict(items):
        time.sleep(0.035)
        return [1 for _ in items]

    async def scenario():
        app = Judge(lambda: predict, Settings(deadline=0.01))
        await app.start()
        assert await call(app, ["slow"]) == (503, {})
        await asyncio.sleep(0.08)
        assert (await call(app, ["slow"]))[0] == 200
        assert not app.active and app.ready
        await app.stop()

    asyncio.run(scenario())


def test_mixed_items_and_complete_cache_key():
    sample = dict(text="x", quoted="y", pictures=1, earlier=["z", "w"])
    variants = [
        sample,
        dict(sample, text="x!"),
        dict(sample, quoted="Y"),
        dict(sample, pictures=0),
        dict(sample, earlier=["w", "z"]),
        dict(sample, earlier=["z\nw"]),
        dict(sample, earlier=[]),
        {"text": "x"},
    ]
    calls = []

    def model(items):
        calls.append(items)
        return list(range(len(items)))

    async def scenario():
        svc = Judge(lambda: model)
        await svc.start()
        p = ["x", *variants]
        same = dict(reversed(list(sample.items())))
        a, b = await asyncio.gather(call(svc, p + [same]), call(svc, [sample, same]))
        assert a[0] == 200 and b[0] == 200
        assert calls == [p]
        vals = a[1]["scores"]
        assert len(set(vals)) == len(p)
        assert [vals[1], vals[-1]] == b[1]["scores"] == [vals[1]] * 2
        assert await call(svc, [same] * 2) == b
        assert calls == [p]
        assert len(svc.cache) == len(p)
        assert all(
            type(k) is bytes and len(k) == 32 and all(type(x) is float for x in v)
            for k, v in svc.cache.items()
        )
        await svc.stop()

    asyncio.run(scenario())


def test_strict_context_limits_and_atomic_rejection():
    bad = [{}, {"text": True}, {"text": " "}]
    bad.extend(
        dict(text="x", **opts)
        for opts in [
            {"unknown": 1},
            {"name": "Ada"},
            {"reply_to": ["Bea"]},
            {"earlier": "x"},
            {"earlier": [["a"]]},
            {"earlier": ["a", " "]},
            {"quoted": []},
            {"pictures": True},
            {"pictures": "1"},
            {"pictures": 4.0},
            {"pictures": -1},
            {"pictures": 5},
        ]
    )
    large = [
        {"earlier": ["x"] * 6},
        {"earlier": ["a" * 4097]},
        {"quoted": "😀" * 1025},
        {"text": "a" * 8193},
    ]

    async def scenario():
        svc = Judge(lambda: lambda xs: [0] * len(xs))
        await svc.start()
        for item in bad:
            assert await call(svc, ["ok", item]) == (400, {})
        for item in large:
            assert await call(svc, ["ok", {"text": "x", **item}]) == (413, {})
        assert await call(svc, chunks=[b'[{"text":"hi","text":"bye"}]']) == (400, {})
        assert not svc.cache and not svc.active
        maximum = dict(
            text="x" * 8192,
            earlier=["x" * 4096] * 5,
            quoted="x" * 4096,
            pictures=4,
        )
        assert (await call(svc, [maximum]))[0] == 200
        await svc.stop()

    asyncio.run(scenario())
