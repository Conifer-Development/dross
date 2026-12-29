"""From a post to token IDs. The words of the prompt live in seen_format.py, which is the file the scores and cut-offs were measured with."""

import seen_format

# What one model reads: every post alone, or with the quote, picture count and earlier posts the caller sent.
READS = ("text", "context")
SPECIAL = 64  # Room for the fixed words around the post and its context.
MAX_TOKENS = seen_format.TEXT_TOKENS + seen_format.CONTEXT_TOKENS + SPECIAL


class Prompt:
    def __init__(self, tk, reads="text"):
        if reads not in READS:
            raise ValueError("a model reads text or context")
        self.tk = tk
        self.reads = reads
        self.max_length = MAX_TOKENS if reads == "context" else seen_format.TEXT_TOKENS + SPECIAL
        if len(self([""])[0]) > SPECIAL:
            raise ValueError("this tokenizer needs more room for the fixed words")

    def __call__(self, posts):
        posts = [{"text": p} if isinstance(p, str) else p for p in posts]
        context = [
            seen_format.context(p.get("quoted"), p.get("pictures"), p.get("earlier", ()))
            if self.reads == "context"
            else ""
            for p in posts
        ]
        return seen_format.ids(self.tk, [seen_format.seen(p["text"]) for p in posts], context)
