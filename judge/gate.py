"""The public door of a hosted judge. It knows who may ask and how much the graphics card may cost.

Everyone gets their own address, https://HOST/KEY. The gate knows only the keys' SHA-256. It passes the posts on
and neither keeps nor logs them. Strangers get a 404 and never start the graphics card."""

import asyncio
import json
from hashlib import sha256

from service import MAX_BODY, MAX_LIST, Judge, Settings


class Gate:
    def __init__(self, people, ask, allowed, settings=Settings()):
        """people: {sha256 of a key: name}. ask(body) -> (status, bytes). allowed() -> whether the budget has room."""
        self.people = people
        self.ask = ask
        self.allowed = allowed
        self.quota = Judge(None, settings)

    async def route(self, scope, receive):
        key, _, path = scope["path"].lstrip("/").partition("/")
        person = self.people.get(sha256(key.encode()).hexdigest())
        if not person or path != "v1/score":
            return 404, b"{}"
        if scope["method"] != "POST":
            return 405, b"{}"
        if not self.quota.allow(person, 1):
            return 429, b"{}"
        headers = dict(scope["headers"])
        if headers.get(b"content-type", b"").split(b";")[0].strip().lower() != b"application/json":
            return 415, b"{}"
        body = bytearray()
        async with asyncio.timeout(5):
            while True:
                event = await receive()
                if event["type"] != "http.request":
                    return 400, b"{}"
                body += event.get("body", b"")
                if len(body) > MAX_BODY:
                    return 413, b"{}"
                if not event.get("more_body"):
                    break
        posts = json.loads(body)
        if not isinstance(posts, list) or not posts:
            return 400, b"{}"
        if len(posts) > MAX_LIST:
            return 413, b"{}"
        if not self.quota.allow(person, len(posts) - 1):
            return 429, b"{}"
        if not await self.allowed():
            return 503, b"{}"
        return await self.ask(bytes(body))

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return
        try:
            status, body = await self.route(scope, receive)
        except (ValueError, RecursionError):
            status, body = 400, b"{}"
        except Exception as error:
            # Only its kind. The rest may hold a post.
            print(f"gate: {type(error).__name__}", flush=True)
            status, body = 503, b"{}"
        headers = [(b"content-type", b"application/json"), (b"cache-control", b"no-store")]
        if status in (429, 503):
            headers.append((b"retry-after", b"5"))
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": body})
