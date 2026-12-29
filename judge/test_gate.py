"""Who gets through the gate of a hosted judge. Needs no Modal account. All posts are made up."""

import asyncio
import json
from hashlib import sha256

from gate import Gate
from service import MAX_BODY, Settings

PEOPLE = {sha256(b"ann-key").hexdigest(): "ann", sha256(b"bo-key").hexdigest(): "bo"}


def build(room=True, answer=(200, b'{"scores":[0.5]}'), **limits):
    asked = []

    async def ask(body):
        asked.append(body)
        if isinstance(answer, Exception):
            raise answer
        return answer

    async def allowed():
        return room

    return Gate(PEOPLE, ask, allowed, Settings(**limits)), asked


def call(gate, path, body=b'["Hi."]', method="POST", kind=b"application/json"):
    sent = []

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        sent.append(message)

    scope = dict(type="http", path=path, method=method, client=("1.1.1.1", 1), headers=[(b"content-type", kind)])
    asyncio.run(gate(scope, receive, send))
    return sent[0]["status"], sent[1]["body"]


def test_only_a_known_key_reaches_the_card():
    gate, asked = build()
    for path in ("/", "/v1/score", "/health", "/wrong/v1/score", "//v1/score", "/ann-key", "/ann-key/health", f"/{next(iter(PEOPLE))}/v1/score"):
        assert call(gate, path) == (404, b"{}")
    assert asked == []
    assert call(gate, "/ann-key/v1/score") == (200, b'{"scores":[0.5]}')
    assert asked == [b'["Hi."]']


def test_bad_requests_never_wake_the_card():
    gate, asked = build()
    path = "/ann-key/v1/score"
    assert call(gate, path, method="GET")[0] == 405
    assert call(gate, path, kind=b"text/plain")[0] == 415
    for body in (b"", b"[", b"{}", b"[]", b"[" * 100_000):
        assert call(gate, path, body)[0] == 400
    assert call(gate, path, b"x" * (MAX_BODY + 1))[0] == 413
    assert call(gate, path, json.dumps(["a"] * 65).encode())[0] == 413
    assert asked == []


def test_each_person_has_their_own_limit():
    gate, _ = build(burst=3, rate=0.001)
    assert call(gate, "/ann-key/v1/score", b'["a","b","c"]')[0] == 200
    assert call(gate, "/ann-key/v1/score")[0] == 429
    assert call(gate, "/bo-key/v1/score")[0] == 200


def test_an_empty_budget_keeps_the_card_off():
    gate, asked = build(room=False)
    assert call(gate, "/ann-key/v1/score") == (503, b"{}")
    assert asked == []


def test_a_failure_never_repeats_a_post(caplog, capsys):
    gate, _ = build(answer=RuntimeError("Hi."))
    assert call(gate, "/ann-key/v1/score") == (503, b"{}")
    assert not caplog.text and "".join(capsys.readouterr()) == "gate: RuntimeError\n"
