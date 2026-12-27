"""Choose thresholds on dev. Compare fixed thresholds on the two independent tests."""

import modal

from common import evaluation, mounts, report, root, tables, volume, worker

app = modal.App("dross-cuts")
image = tables.pip_install("scikit-learn")


@app.function(image=worker(image), volumes=mounts)
def evaluate(tag: str, cuts: list[float]) -> None:
    import numpy as np
    import pandas as pd

    volume.reload()
    for name in evaluation if cuts else evaluation[:1]:
        data = pd.read_parquet(root / name)
        scores = []
        for model in tag.split("+"):
            result = pd.read_parquet(root / "z" / f"{model}__{name}")
            if not np.array_equal(data.id, result.id):
                raise ValueError(f"Scores out of order for {model} on {name}")
            scores.append(result.z.to_numpy(dtype=float))
        values = np.mean(scores, axis=0)
        weights = data.w.values if "w" in data else np.ones(len(data))
        positive = data.votes.values >= 2
        fine = data.votes.values == 0
        print(name, len(data), "posts, median characters", data.text.str.len().median())
        if name == "dev.parquet":
            order = np.argsort(-values[fine])
            cumulative = np.cumsum(weights[fine][order]) / weights[fine].sum()
            for rate in (0.003, 0.005, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1):
                threshold = values[fine][order][np.searchsorted(cumulative, rate)]
                recall = (weights * (values > threshold))[positive].sum() / weights[positive].sum()
                print(f"{100 * rate:.1f}% fine -> cut {threshold:.2f}  slop {100 * recall:.0f}%")
        else:
            report(tag + " " + name, values, data, weighted_auc=True)
            for threshold in cuts:
                marked = weights * (values > threshold)
                recall = marked[positive].sum() / weights[positive].sum()
                errors = marked[fine].sum() / weights[fine].sum()
                print(f"{threshold} {name} slop {100 * recall:.0f}% fine {100 * errors:.1f}%")
            if name == "gold2.parquet":
                report("few-shot judge", data.s.values, data, weighted_auc=True)


@app.local_entrypoint()
def main(tag: str = "g12", cuts: str = "") -> None:
    evaluate.remote(tag, [float(x) for x in cuts.split(",") if x])
