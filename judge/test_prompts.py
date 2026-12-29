"""A stand-in tokenizer: one ID per character, plus a start token."""

import pytest

import seen_format
from prompts import Prompt


class Tokenizer:
    def __call__(self, texts, add_special_tokens=True):
        def encode(t):
            return ([-1] if add_special_tokens else []) + list(map(ord, t))

        return {"input_ids": encode(texts) if isinstance(texts, str) else list(map(encode, texts))}


def render(ids):
    assert ids[0] == -1 and -1 not in ids[1:]
    return "".join(map(chr, ids[1:]))


POST = {
    "text": " Hi @Ada, see x.com/ada/status/1 ",
    "quoted": "By @bob",
    "pictures": 2,
    "earlier": ["Today", "Last week"],
}


def test_context():
    assert render(Prompt(Tokenizer(), "context")([POST])[0]) == (
        'Post from X:\nQuotes a post: "By @someone"\nPictures: 2\nEarlier posts by this account:\n- Today\n- Last week'
        '\n\nThe post:\n"Hi @someone, see"\n\nSlop?'
    )


def test_text_only():
    plain = 'Post from X:\n"Hi @someone, see"\n\nSlop?'
    assert render(Prompt(Tokenizer())([POST])[0]) == plain
    assert render(Prompt(Tokenizer(), "context")([POST["text"]])[0]) == plain


def test_long_posts_keep_their_end_and_fit():
    post = {"text": "x " * 4000, "quoted": "q " * 2000, "pictures": 4, "earlier": ["e " * 2000] * 5}
    for reads in ("text", "context"):
        pack = Prompt(Tokenizer(), reads)
        ids = pack([post])[0]
        assert len(ids) <= pack.max_length
        assert render(ids).endswith('"\n\nSlop?')


def test_one_post_reads_the_same_in_any_batch():
    pack = Prompt(Tokenizer(), "context")
    assert pack(["other", POST, {"text": "third"}])[1] == pack([POST])[0]


def test_unknown_setting():
    with pytest.raises(ValueError):
        Prompt(Tokenizer(), "everything")
