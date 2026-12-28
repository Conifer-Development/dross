"""Train ModernBERT on the first round and score the full pool cheaply."""

import re
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import modal

from common import (
    batches,
    evaluation,
    mounts,
    report,
    root,
    save_scores,
    tables,
    training,
    volume,
    worker,
)

app = modal.App("dross-screen")
MODEL = "answerdotai/ModernBERT-large"


def normalize(text: str) -> str:
    return re.sub(r"https?://\S+", "URL", re.sub(r"[ \t]*\n\s*", " / ", text)).strip()[:1500]


def fit(model: Any, tokenizer: Any, data: Any, epochs: int, rate: float) -> None:
    import numpy as np
    import torch

    rng = np.random.default_rng(0)
    torch.manual_seed(0)
    texts = [normalize(x) for x in data.text]
    targets = data.target.values.astype("float32")
    weights = data.weight.values.astype("float32")
    steps = epochs * len(texts) // 32
    optimizer = torch.optim.AdamW(
        [
            {"params": [p for p in model.parameters() if p.ndim >= 2], "weight_decay": 0.01},
            {"params": [p for p in model.parameters() if p.ndim < 2], "weight_decay": 0},
        ],
        lr=rate,
        fused=True,
    )
    schedule = torch.optim.lr_scheduler.LambdaLR(
        optimizer, lambda s: min(1, (s + 1) / (0.06 * steps + 1)) * max(0, (steps - s) / steps)
    )
    model.train()
    step = 0
    while step < steps:
        for batch in batches(texts, 32, rng):
            if step >= steps:
                break
            tokens = tokenizer(
                [texts[i] for i in batch], padding=True, truncation=True, max_length=192, return_tensors="pt"
            )
            with torch.autocast("cuda", dtype=torch.bfloat16):
                logits = model(**tokens.to("cuda")).logits[:, 0]
            loss = torch.nn.functional.binary_cross_entropy_with_logits(
                logits.float(),
                torch.tensor(targets[batch], device="cuda"),
                weight=torch.tensor(weights[batch], device="cuda"),
            )
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            schedule.step()
            optimizer.zero_grad(set_to_none=True)
            step += 1


@app.function(image=worker(training), volumes=mounts, gpu="A10G", timeout=5400, cpu=4, memory=32768)
def train() -> None:
    import numpy as np
    import pandas as pd
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    volume.reload()
    tokenizer = AutoTokenizer.from_pretrained(MODEL)
    model = AutoModelForSequenceClassification.from_pretrained(MODEL, num_labels=1, dtype=torch.float32).cuda()
    for name, epochs, rate in (("t_llm.parquet", 2, 4e-5), ("t_mix.parquet", 3, 4e-5 * 0.7)):
        fit(model, tokenizer, pd.read_parquet(root / name), epochs, rate)
        model.save_pretrained(root / "m/mb")
        tokenizer.save_pretrained(root / "m/mb")
        volume.commit()
    model.eval()
    for name in evaluation[:2]:
        data = pd.read_parquet(root / name)
        texts = [normalize(x) for x in data.text]
        order = np.argsort([len(x) for x in texts])
        scores = np.zeros(len(data), "float32")
        with torch.inference_mode(), torch.autocast("cuda", dtype=torch.bfloat16):
            for i in range(0, len(order), 256):
                batch = order[i : i + 256]
                tokens = tokenizer(
                    [texts[j] for j in batch], padding=True, truncation=True, max_length=192, return_tensors="pt"
                )
                scores[batch] = model(**tokens.to("cuda")).logits[:, 0].float().cpu().numpy()
        save_scores("mb", name, data, scores)
        report(name, scores, data)
    volume.commit()


@app.function(image=worker(training), volumes=mounts, gpu="A10G", timeout=9000, cpu=6, memory=32768)
def bulk(part: int) -> None:
    """Keep the original batch boundaries across restarts by checkpointing in pool order."""
    import numpy as np
    import pandas as pd
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    volume.reload()
    path = root / f"z/mbpool_{part}.parquet"
    tokenizer = AutoTokenizer.from_pretrained(MODEL)
    model = (
        AutoModelForSequenceClassification.from_pretrained(root / "m/mb", num_labels=1, dtype=torch.float16)
        .cuda()
        .eval()
    )
    pool = pd.read_parquet(root / "pool.parquet", columns=["id", "text"])
    size = len(pool) // 4 + 1
    data = pool.iloc[part * size : (part + 1) * size]
    texts = [normalize(x) for x in data.text]
    order = np.argsort([len(x) for x in texts])
    scores = pd.read_parquet(path).z.to_numpy(copy=True) if path.exists() else np.full(len(data), np.nan, "float32")
    pending = []
    offset = 0
    while offset < len(order):
        length = len(texts[order[min(offset + 511, len(order) - 1)]])
        size = 1024 if length < 150 else 512 if length < 400 else 256
        batch = order[offset : offset + size]
        if np.isnan(scores[batch]).any():
            pending.append(batch)
        offset += size

    def tokenize(batch):
        return batch, tokenizer(
            [texts[i] for i in batch], padding=True, truncation=True, max_length=160, return_tensors="pt"
        )

    with ThreadPoolExecutor(4) as workers, torch.inference_mode():
        for start in range(0, len(pending), 64):
            for batch, tokens in workers.map(tokenize, pending[start : start + 64]):
                scores[batch] = model(**tokens.to("cuda")).logits[:, 0].float().cpu().numpy()
            pd.DataFrame({"id": data.id.values, "z": scores}).to_parquet(path)
            volume.commit()


@app.function(image=worker(tables), volumes=mounts, memory=16384)
def combine() -> None:
    import pandas as pd

    volume.reload()
    scores = pd.concat([pd.read_parquet(root / f"z/mbpool_{i}.parquet") for i in range(4)])
    if scores.z.isna().any():
        raise ValueError("Incomplete pool scores")
    scores.to_parquet(root / "z/mbpool.parquet")
    volume.commit()


@app.local_entrypoint()
def main(step: str) -> None:
    if step == "train":
        train.remote()
    elif step == "score":
        list(bulk.map(range(4)))
        combine.remote()
    else:
        raise ValueError(step)
