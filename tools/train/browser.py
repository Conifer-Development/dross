"""Distill the two sets of scores into the browser's 12-layer encoder."""

import json
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

import modal

from common import (
    Row,
    evaluation,
    mounts,
    report,
    root,
    save_scores,
    training,
    volume,
    worker,
)
from pieces import count, dump, encode, read, vocabulary

app = modal.App("dross-browser")
image = worker(training.env({"HF_HOME": "/tmp/hfm"})).add_local_python_source("pieces")
gpu = {"image": image, "gpu": "A100-40GB", "volumes": mounts, "timeout": 9000, "cpu": 4, "memory": 49152}
BASE = "BAAI/bge-small-en-v1.5"


def load(name: str) -> Any:
    return json.loads((root / name).read_text())


@app.function(image=image, volumes=mounts, cpu=16, memory=65536, timeout=3000)
def prep() -> None:
    """Count half the pool in a fixed order, then restore every encoded row to pool order."""
    import numpy as np
    import pandas as pd
    from transformers import AutoTokenizer

    volume.reload()
    pool = pd.read_parquet(root / "pool.parquet", columns=["id", "text"])
    texts = pool.text.tolist()
    base = AutoTokenizer.from_pretrained("nreimers/MiniLM-L6-H384-uncased").get_vocab()
    chunks = [texts[i::64] for i in range(64)]
    with ProcessPoolExecutor(16) as workers:
        counts = Counter()
        for result in workers.map(count, chunks[:32]):
            counts.update(result)
        vocab, init = vocabulary(counts, base)
        (root / "vocab3.json").write_text(json.dumps({"vocab": vocab, "init": init}))
        volume.commit()
        encoded = [None] * len(texts)
        for i, chunk in enumerate(workers.map(encode, [vocab] * 64, chunks)):
            encoded[i::64] = chunk
    lengths = np.array([len(ids) for ids in encoded], "uint8")
    np.savez(root / "enc3.npz", ln=lengths, x=np.concatenate(encoded), id=pool.id.values)
    volume.commit()


def embeddings(model: Any, init: list[int]) -> Any:
    import torch

    layer = model.bert.embeddings
    weights = layer.word_embeddings.weight.data[torch.tensor(init)].clone()
    layer.word_embeddings = torch.nn.Embedding.from_pretrained(weights, freeze=False, padding_idx=0)
    model.config.vocab_size = len(init)
    return layer.word_embeddings.weight


def pool_tokens() -> tuple:
    import numpy as np
    import torch

    with np.load(root / "enc3.npz") as pool:
        lengths = pool["ln"].astype("int64")
        starts = np.append(0, np.cumsum(lengths))[:-1]
        tokens = torch.from_numpy(pool["x"].astype("int32")).cuda()
        return pool["id"], lengths, starts, tokens


def unpack(tokens: Any, starts: Any, lengths: Any, batch: Any) -> Any:
    """Read a batch from the flat token array and pad only to its longest row."""
    import torch

    positions = torch.arange(int(lengths[batch].max()), device="cuda")[None]
    addresses = (starts[batch][:, None] + positions).clamp(max=len(tokens) - 1)
    return (tokens[addresses] * (positions < lengths[batch][:, None])).long()


def update(model: Any, optimizer: Any, loss: Any, step: int, steps: int, rate: float, tag: str) -> None:
    import torch

    for group in optimizer.param_groups:
        group["lr"] = rate * min(1, (step + 1) / (0.05 * steps)) * max(0, 1 - step / steps)
    loss.backward()
    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
    optimizer.step()
    optimizer.zero_grad(set_to_none=True)
    if (step + 1) % 2000 == 0:
        print(tag, step + 1, steps, float(loss.detach()), flush=True)
        model.save_pretrained(root / "m" / (tag + "-partial"))
        volume.commit()


@app.function(**gpu)
def fill() -> None:
    """Optional masked-token training for the h12 run."""
    import numpy as np
    import torch
    from transformers import AutoModelForMaskedLM

    volume.reload()
    torch.manual_seed(0)
    rng = np.random.default_rng(0)
    config = load("vocab3.json")
    size = len(config["vocab"])
    model = AutoModelForMaskedLM.from_pretrained(BASE, dtype=torch.float32)
    weights = embeddings(model, config["init"])
    head = model.cls.predictions
    head.decoder = torch.nn.Linear(weights.shape[1], size)
    head.decoder.weight = weights
    torch.nn.init.zeros_(head.decoder.bias)
    head.bias = head.decoder.bias
    model = model.cuda()
    ids, lengths, starts, tokens = pool_tokens()
    keep = ~np.isin(ids, load("sealed_ids.json")) & (lengths > 8)
    order = np.argsort(lengths[keep], kind="stable")
    starts = torch.from_numpy(starts[keep][order]).cuda()
    lengths = torch.from_numpy(lengths[keep][order]).cuda()
    steps = 3 * len(lengths) // 768
    optimizer = torch.optim.AdamW(model.parameters(), lr=4e-4, weight_decay=0.01, fused=True)
    model.train()
    for step in range(steps):
        start = int(rng.integers(0, len(lengths) - 768 * 8))
        batch = start + torch.randperm(768 * 8, device="cuda")[:768]
        ids = unpack(tokens, starts, lengths, batch)
        hidden = (torch.rand(ids.shape, device="cuda") < 0.15) & (ids > 3)
        targets = ids[hidden]
        draw = torch.rand(ids.shape, device="cuda")
        masked = torch.where(hidden & (draw < 0.85), 1, ids)
        masked = torch.where(hidden & (draw > 0.95), torch.randint(4, size, ids.shape, device="cuda"), masked)
        with torch.autocast("cuda", dtype=torch.bfloat16):
            features = model.bert(input_ids=masked, attention_mask=(ids > 0).long()).last_hidden_state[hidden]
            logits = model.cls(features)
        loss = torch.nn.functional.cross_entropy(logits.float(), targets)
        update(model, optimizer, loss, step, steps, 4e-4, "x12")
    model.save_pretrained(root / "m/x12")
    volume.commit()


def targets(rng: Any) -> tuple:
    """Prefer the 8B score. Keep all its rows and half the screen's low scores."""
    import numpy as np
    import pandas as pd

    screen = pd.read_parquet(root / "z/mbpool.parquet")
    teacher = pd.concat([pd.read_parquet(root / f"z/ask_{i}.parquet") for i in range(6)]).set_index("id").z
    scores = screen[~screen.id.isin(load("sealed_ids.json"))].copy()
    override = scores.id.map(teacher)
    scores["z"] = override.fillna(scores.z)
    prob = 1 / (1 + np.exp(-scores.z.values / 1.0))
    keep = (prob > 0.03) | override.notna().values | (rng.random(len(prob)) < 0.5)
    return scores[keep], prob[keep].astype("float32")


def pack(rows: list[list[int]]) -> Any:
    import torch

    ids = torch.zeros(len(rows), max(map(len, rows)), dtype=torch.long)
    for i, row in enumerate(rows):
        ids[i, : len(row)] = torch.tensor(row)
    return ids.cuda()


def predict(model: Any, ids: Any) -> Any:
    import torch

    with torch.autocast("cuda", dtype=torch.bfloat16):
        return model(input_ids=ids, attention_mask=(ids > 0).long()).logits[:, 0].float()


@app.function(**gpu)
def small(tag: str) -> None:
    """Train g12 directly or h12 from the masked-token checkpoint."""
    import numpy as np
    import pandas as pd
    import torch
    from torch.nn.functional import binary_cross_entropy_with_logits
    from transformers import AutoModelForSequenceClassification

    volume.reload()
    seed = 2 if tag == "g12" else 3
    drop = 0.0 if tag == "g12" else 0.05
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    config = load("vocab3.json")
    vocab = {word: i for i, word in enumerate(config["vocab"])}
    name = BASE if tag == "g12" else root / "m/x12"
    model = AutoModelForSequenceClassification.from_pretrained(name, num_labels=1, dtype=torch.float32)
    if len(model.bert.embeddings.word_embeddings.weight) != len(vocab):
        embeddings(model, config["init"])
    model = model.cuda()

    ids, lengths, starts, tokens = pool_tokens()
    scores, prob = targets(rng)
    positions = pd.Series(np.arange(len(ids)), index=ids).loc[scores.id].values
    order = np.argsort(lengths[positions], kind="stable")
    likely = torch.from_numpy(order[prob[order] > 0.08]).cuda()
    all_rows = torch.from_numpy(order.copy()).cuda()
    starts = torch.from_numpy(starts[positions]).cuda()
    lengths = torch.from_numpy(lengths[positions]).cuda()
    soft = torch.from_numpy(prob).cuda()
    logits = torch.from_numpy(scores.z.values.astype("float32")).clamp(-5, 5).cuda()
    hard = pd.read_parquet(root / "t_mix2.parquet")
    examples = [read(t, vocab) for t in hard.text]
    labels = torch.tensor(hard.target.values).float().cuda()
    weights = torch.tensor(hard.weight.values).float().cuda()

    optimizer = torch.optim.AdamW(
        [
            {"params": [p for p in model.parameters() if p.ndim >= 2], "weight_decay": 0.01},
            {"params": [p for p in model.parameters() if p.ndim < 2], "weight_decay": 0},
        ],
        lr=3e-4,
        fused=True,
    )
    model.train()
    steps = 6 * len(scores) // 512
    for step in range(steps):
        rows = likely if rng.random() < 0.5 else all_rows
        start = int(rng.integers(0, max(1, len(rows) - 512 * 8)))
        window = rows[start : start + 512 * 8]
        batch = window[torch.randperm(len(window), device="cuda")[:512]]
        ids = unpack(tokens, starts, lengths, batch)
        if drop:
            ids = torch.where((torch.rand_like(ids, dtype=torch.float) < drop) & (ids > 3), 1, ids)
        predictions = predict(model, ids)
        loss = (
            binary_cross_entropy_with_logits(predictions, soft[batch])
            + 0.05 * ((predictions - logits[batch]) ** 2).mean()
        )
        if step % 4 == 0:
            sample = rng.integers(0, len(examples), 64)
            hard_scores = predict(model, pack([examples[i] for i in sample]))
            loss = loss + 0.3 * binary_cross_entropy_with_logits(hard_scores, labels[sample], weight=weights[sample])
        update(model, optimizer, loss, step, steps, 3e-4, tag)

    model.eval()
    with torch.inference_mode():
        for filename in evaluation:
            data = pd.read_parquet(root / filename)
            rows = [read(text, vocab) for text in data.text]
            values = np.concatenate(
                [predict(model, pack(rows[i : i + 200])).cpu().numpy() for i in range(0, len(rows), 200)]
            )
            save_scores(tag, filename, data, values)
            report(filename, values, data)
    model.save_pretrained(root / "m" / tag)
    volume.commit()


@app.function(image=image, volumes=mounts, cpu=4, memory=16384)
def export(tag: str, texts: list[str]) -> tuple[bytes, list[Row]]:
    """Return PyTorch scores alongside the binary for browser parity checks."""
    import torch
    from transformers import AutoModelForSequenceClassification

    volume.reload()
    vocab = load("vocab3.json")["vocab"]
    indices = {word: i for i, word in enumerate(vocab)}
    model = AutoModelForSequenceClassification.from_pretrained(
        root / "m" / tag, num_labels=1, dtype=torch.float32
    ).eval()
    result = []
    with torch.inference_mode():
        for text in texts:
            ids = read(text, indices)
            score = float(model(input_ids=torch.tensor([ids])).logits[0, 0])
            result.append({"text": text, "pieces": ids, "score": round(score, 4)})
    return dump(model, vocab), result


@app.local_entrypoint()
def main(data: str, step: str, tag: str = "g12") -> None:
    if tag not in ("g12", "h12"):
        raise ValueError(tag)
    if step == "prep":
        prep.remote()
    elif step == "train":
        if tag == "h12":
            fill.remote()
        small.remote(tag)
    elif step == "export":
        folder = Path(data)
        samples = json.loads(Path("../../tests/network.json").read_text())
        binary, rows = export.remote(tag, [sample["text"] for sample in samples])
        (folder / f"{tag}.bin").write_bytes(binary)
        (folder / f"{tag}.json").write_text(json.dumps(rows))
    else:
        raise ValueError(step)
