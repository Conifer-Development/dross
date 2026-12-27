"""Shared Modal resources and evaluation for the Dross training stages."""

import os
from pathlib import Path
from typing import Any

import modal

volume_name = os.getenv("DROSS_VOLUME", "dross-training")
volume = modal.Volume.from_name(volume_name, create_if_missing=True)
mounts = {"/v": volume}
root = Path("/v")
tables = modal.Image.debian_slim(python_version="3.12").pip_install("pyarrow==20.0.0", "pandas==2.3.1")
training = tables.pip_install(
    "torch==2.16.0", "transformers==5.27.1", "numpy", "sentencepiece", "tiktoken", "protobuf", "scikit-learn"
).env({"HF_HOME": "/v/hf2", "TOKENIZERS_PARALLELISM": "true"})
evaluation = ("dev.parquet", "gold_l.parquet", "gold2.parquet")
Row = dict[str, Any]


def batches(texts: list[str], size: int, rng: Any) -> list:
    """Shuffle within an epoch while keeping batches of similar length to limit padding."""
    import numpy as np

    order = rng.permutation(len(texts))
    groups = np.array_split(order, max(1, len(order) // (size * 32)))
    order = np.concatenate([group[np.argsort([len(texts[i]) for i in group])] for group in groups])
    result = [order[i : i + size] for i in range(0, len(order), size)]
    rng.shuffle(result)
    return result


def save_scores(tag: str, name: str, data: Any, scores: Any) -> None:
    import pandas as pd

    (root / "z").mkdir(exist_ok=True)
    pd.DataFrame({"id": data.id, "z": scores}).to_parquet(root / "z" / f"{tag}__{name}")


def report(name: str, scores: Any, data: Any, *, weighted_auc: bool = False) -> str:
    """Exclude split votes of one out of three. The training logs used unweighted AUC."""
    import numpy as np
    from sklearn.metrics import roc_auc_score

    positive = (data.votes >= 2).values
    fine = (data.votes == 0).values
    weights = data.w.values if "w" in data else np.ones(len(data))
    order = np.argsort(-scores[fine], kind="stable" if weighted_auc else None)
    cumulative = np.cumsum(weights[fine][order]) / weights[fine].sum()
    recall = []
    for rate in (0.005, 0.01, 0.02, 0.03, 0.05):
        index = min(np.searchsorted(cumulative, rate), len(order) - 1)
        threshold = scores[fine][order[index]]
        caught = weights[positive] * (scores[positive] > threshold)
        recall.append(f"{100 * caught.sum() / weights[positive].sum():.0f}%")
    valid = positive | fine
    auc = roc_auc_score(positive[valid], scores[valid], sample_weight=weights[valid] if weighted_auc else None)
    result = f"{name:34s} AUC {auc:.3f} slop caught with .5/1/2/3/5% of fine marked: {' '.join(recall)}"
    print(result, flush=True)
    return result


def worker(image: modal.Image) -> modal.Image:
    """Import this module under the same volume name inside each container."""
    return image.env({"DROSS_VOLUME": volume_name}).add_local_python_source("common")
