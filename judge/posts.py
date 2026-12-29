"""Strict HTTP inputs. All sizes are UTF-8 bytes unless indicated otherwise."""

import json
from hashlib import blake2b

MAX_TEXT = 8192
MAX_EARLIER = 5
STRINGS = {"text": MAX_TEXT, "quoted": 4096}
ALLOWED = set(STRINGS) | {"pictures", "earlier"}


class TooLarge(ValueError):
    pass


def unique_object(pairs):
    """JSON's default last-key-wins behaviour is ambiguous when hashing."""
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError
    return obj


def key_for(item, secret):
    # Hash complete *original* item before cleaning or clipping. Type, empty
    # versus absent, list order and separators all survive serialization.
    raw = json.dumps(item, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return blake2b(raw.encode(), key=secret, digest_size=32).digest()


def prepare(item):
    def checked(t, limit):
        if not isinstance(t, str) or not t.strip():
            raise ValueError
        if len(t.encode()) > limit:
            raise TooLarge
        return t

    if isinstance(item, str):
        return checked(item, MAX_TEXT)
    if not isinstance(item, dict) or "text" not in item or item.keys() - ALLOWED:
        raise ValueError
    result = {}
    for k, v in item.items():
        if k in STRINGS:
            result[k] = checked(v, STRINGS[k])
        elif k == "pictures":
            if type(v) is not int or not 0 <= v <= 4:
                raise ValueError
            result[k] = v
        else:
            if not isinstance(v, list):
                raise ValueError
            if len(v) > MAX_EARLIER:
                raise TooLarge
            result[k] = [checked(s, STRINGS["quoted"]) for s in v]
    return result
