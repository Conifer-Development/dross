"""The tokenizer and binary layout shared with extension/src/pieces.ts and network.ts."""

import re
import struct
import unicodedata
from typing import Any

DROP = re.compile(
    "[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufe00-\ufe0f\ufeff"
    "\U0001f3fb-\U0001f3ff\u0300-\u036f\u0483-\u0489\u20d0-\u20ff]"
)
QUOTE = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "`": "'", "\r": "\n"})
EMOJI = "\u2190-\u2bff\u3030\u303d\U0001f000-\U0001faff"
TOKEN = re.compile(f"https?://\\S+|@\\w+|\\n\\s*|[0-9]+|[{EMOJI}]|[^\\W\\d_]+|\\S")
IS_EMOJI = re.compile(f"[{EMOJI}]")
MARKS = ["<url>", "<name>", "<line>", "<gap>", "<caps>", "<n2>", "<n3>", "<n4>", "<n5>", "<emoji>"]


def words(text: str) -> list[str]:
    """Preserve capitalization, paragraph breaks and emoji before splitting words."""
    result = []
    normalized = unicodedata.normalize("NFKD", text[:1500].translate(QUOTE))
    for word in TOKEN.findall(DROP.sub("", normalized)):
        first = word[0]
        if first == "\n":
            result.append("<gap>" if word.count("\n") > 1 else "<line>")
        elif first == "@" and len(word) > 1:
            result.append("<name>")
        elif word.startswith("http") and "://" in word:
            result.append("<url>")
        elif "0" <= first <= "9":
            result.append(word if len(word) == 1 else f"<n{min(len(word), 5)}>")
        elif IS_EMOJI.match(first):
            result.append(first)
        else:
            if len(word) > 1 and word == word.upper() and word != word.lower():
                result.append("<caps>")
            result.append(word.lower())
        if len(result) >= 200:
            break
    return result


def split(word: str, vocab: dict[str, int]) -> list[int]:
    """Greedy WordPiece. A failed suffix makes the whole word unknown."""
    result = []
    start = 0
    while start < len(word):
        for end in range(min(len(word), start + 18), start, -1):
            piece = word[start:end] if start == 0 else "##" + word[start:end]
            if piece in vocab:
                result.append(vocab[piece])
                start = end
                break
        else:
            return [1]
    return result


def read(text: str, vocab: dict[str, int], n: int = 126, c: dict[str, list[int]] | None = None) -> list[int]:
    """Reserve two positions for the start and end markers."""
    pieces = []
    for word in words(text):
        ids = c.get(word) if c is not None else None
        if ids is None:
            if word in vocab:
                ids = [vocab[word]]
            elif IS_EMOJI.match(word):
                ids = [vocab["<emoji>"]]
            elif len(word) > 40:
                ids = [1]
            else:
                ids = split(word, vocab)
            if c is not None and len(c) < 1000000:
                c[word] = ids
        pieces.extend(ids)
        if len(pieces) >= n:
            break
    return [2] + pieces[:n] + [3]


def count(texts: list[str]) -> Any:
    from collections import Counter

    counts = Counter()
    for text in texts:
        counts.update(words(text))
    return counts


def vocabulary(counts: Any, base: dict[str, int]) -> tuple[list[str], list[int]]:
    """Map frequent pieces to pretrained rows and new symbols to unused rows."""
    from collections import Counter

    emoji = [word for word, _ in counts.most_common() if IS_EMOJI.match(word)][:250]
    ordinary = {word: i for word, i in base.items() if not word.startswith("[")}
    inverse = {i: word for word, i in base.items()}
    freq = Counter()
    for word, total in counts.items():
        if word in MARKS or IS_EMOJI.match(word) or len(word) > 40:
            continue
        for i in split(word, ordinary):
            if i != 1:
                freq[inverse[i]] += total
    keep = {word for word in ordinary if len(word.replace("##", "")) == 1 and word.isascii()}
    room = 14000 - len(keep) - 4 - len(MARKS) - len(emoji)
    top = [word for word, _ in freq.most_common() if word not in keep and word not in emoji][:room]
    vocab = ["<pad>", "<unk>", "<start>", "<end>"] + MARKS + emoji + sorted(keep - set(emoji)) + top
    init = [base[key] for key in ("[PAD]", "[UNK]", "[CLS]", "[SEP]")]
    init.extend(base.get(word, base[f"[unused{i + 1}]"]) for i, word in enumerate(MARKS + emoji))
    init.extend(base[word] for word in vocab[4 + len(MARKS) + len(emoji) :])
    return vocab, init


def encode(vocab: list[str], texts: list[str]) -> list:
    import numpy as np

    indices = {word: i for i, word in enumerate(vocab)}
    cache = {}
    return [np.array(read(text, indices, c=cache), "uint16") for text in texts]


def dump(model: Any, vocab: list[str], places: int = 128) -> bytes:
    """Store one scale per matrix row and interleave 16 outputs for the browser kernel."""
    import numpy as np

    state = {name: tensor.float().cpu().numpy() for name, tensor in model.state_dict().items()}
    output = bytearray()

    def floats(array):
        output.extend(np.asarray(array, "<f4").tobytes())

    def padded(data):
        output.extend(data)
        output.extend(b"\0" * (-len(data) % 4))

    def quantize(matrix):
        scale = np.maximum(np.abs(matrix).max(1), 1e-9) / 127
        weights = np.clip(np.round(matrix / scale[:, None]), -127, 127).astype("i1")
        return scale.astype("<f4"), weights

    def dense(name):
        matrix = state[name + ".weight"]
        scale, weights = quantize(matrix)
        floats(scale)
        floats(state[name + ".bias"])
        padded(weights.reshape(-1, 16, matrix.shape[1]).transpose(0, 2, 1).tobytes())

    def norm(name):
        floats(state[name + ".weight"])
        floats(state[name + ".bias"])

    layers = model.config.num_hidden_layers
    tokens = "\n".join(vocab).encode()
    output.extend(struct.pack("<4I", len(vocab), layers, places, len(tokens)))
    padded(tokens)
    scale, weights = quantize(state["bert.embeddings.word_embeddings.weight"])
    floats(scale)
    output.extend(weights.tobytes())
    floats(
        state["bert.embeddings.position_embeddings.weight"][:places]
        + state["bert.embeddings.token_type_embeddings.weight"][:1]
    )
    norm("bert.embeddings.LayerNorm")
    for i in range(layers):
        prefix = f"bert.encoder.layer.{i}."
        for name in ("attention.self.query", "attention.self.key", "attention.self.value", "attention.output.dense"):
            dense(prefix + name)
        norm(prefix + "attention.output.LayerNorm")
        dense(prefix + "intermediate.dense")
        dense(prefix + "output.dense")
        norm(prefix + "output.LayerNorm")
    dense("bert.pooler.dense")
    floats(state["classifier.weight"][0])
    floats(state["classifier.bias"])
    return bytes(output)
