"""Draw independent reader lists, assemble soft labels and hold back test authors."""

import json
import math
import random
from collections import Counter, defaultdict
from pathlib import Path

import modal

from common import Row, mounts, root, tables, volume, worker

app = modal.App("dross-sets")
DEV = {2, 6, 10}
JUDGED = [f"j26_{i}.parquet" for i in range(4)]


@app.function(image=worker(tables), volumes=mounts)
def get(name: str, columns: list[str] | None = None) -> list[Row]:
    import pandas as pd

    volume.reload()
    return pd.read_parquet(root / name, columns=columns).to_dict("records")


@app.function(image=worker(tables), volumes=mounts)
def put(name: str, rows: list[Row]) -> int:
    import pandas as pd

    path = root / name
    path.parent.mkdir(exist_ok=True)
    pd.DataFrame(rows).to_parquet(path)
    volume.commit()
    return len(rows)


def load(path: Path) -> list[Row]:
    return json.loads(path.read_text())


def lists(folder: Path, rows: list[Row], test: bool = False) -> None:
    folder.mkdir(exist_ok=True)
    (folder / "index.json").write_text(json.dumps(rows, default=str))
    for i, start in enumerate(range(0, len(rows), 300)):
        name = str(i) if test else f"{i:02d}"
        posts = [f"### {j}\n{row['text']}" for j, row in enumerate(rows[start : start + 300])]
        (folder / f"{name}.txt").write_text("\n\n".join(posts))


def sample(groups: dict, quotas: dict, rng: random.Random, weighted: bool = False) -> list[Row]:
    result = []
    for key, quota in quotas.items():
        group = groups[key]
        count = min(quota, len(group))
        for row in rng.sample(group, count):
            item = {**row, "k": key}
            if weighted:
                item["w"] = len(group) / count
            result.append(item)
    rng.shuffle(result)
    return result


def score(row: Row) -> float:
    return row["p2"] + row["p3"] + 0.3 * row["p1"]


def bands(rows: list[Row]) -> dict:
    return {
        "hi": [x for x in rows if x["s"] >= 0.5],
        "mid": [x for x in rows if 0.12 <= x["s"] < 0.5],
        "lo": [x for x in rows if x["s"] < 0.12],
    }


def first(folder: Path) -> None:
    """Draw the second test from authors outside the judge's first 30,000 rows."""
    lists(folder / "gold", load(folder / "gold.json"), test=True)
    columns = ["id", "text", "src", "reply", "views", "a", "p0", "p1", "p2", "p3"]
    judged = [row for name in JUDGED for row in get.remote(name, columns)]
    rows = [{**x, "s": score(x)} for x in judged if len(x["text"]) <= 1200]
    groups = bands(sorted(rows, key=lambda x: -x["s"]))
    high = min(1500, len(groups["hi"]))
    mid = min(1300, len(groups["mid"]))
    lists(folder / "read3", sample(groups, {"hi": high, "mid": mid, "lo": 3600 - high - mid}, random.Random(8)))
    sizes = {key: len(group) for key, group in groups.items()}
    (folder / "read3/counts.json").write_text(json.dumps(sizes))

    seen = {x["a"] for x in judged}
    candidates = [x for x in get.remote("j26_t.parquet") if len(x["text"]) <= 1200 and x["a"] not in seen]
    rng = random.Random(21)
    rng.shuffle(candidates)
    unique = []
    for row in candidates:
        if row["a"] not in seen:
            seen.add(row["a"])
            unique.append({**row, "s": score(row)})
    lists(folder / "gold2", sample(bands(unique), {"hi": 600, "mid": 300, "lo": 300}, rng, weighted=True), test=True)


def second(folder: Path) -> None:
    """Spend most of the second round near the 4B model's boundary."""
    rng = random.Random(4)
    lab = {x["id"]: x for x in get.remote("lab.parquet", ["id", "text", "a"])}
    scores = [row for i in range(2) for row in get.remote(f"z/q4_lab_{i}.parquet")]
    seen = {row["a"] for name in ("read3", "gold2") for row in load(folder / name / "index.json")}
    rng.shuffle(scores)
    groups = defaultdict(list)
    for row in scores:
        post = lab[row["id"]]
        if post["a"] in seen or len(post["text"]) > 1200:
            continue
        seen.add(post["a"])
        p = 1 / (1 + math.exp(-row["z"]))
        key = next(
            key for cut, key in ((0.85, "sure"), (0.5, "like"), (0.15, "near"), (0.04, "edge"), (0, "low")) if p >= cut
        )
        groups[key].append({**post, "p": p})
    quotas = {"sure": 600, "like": 1050, "near": 1200, "edge": 600, "low": 150}
    lists(folder / "read4", sample(groups, quotas, rng)[:3600])


def labels(folder: Path, size: int, reader: str = "") -> dict[int, int]:
    result = {}
    for i, start in enumerate(range(0, size, 300)):
        path = folder / (f"{i}.{reader}.json" if reader else f"{i:02d}.json")
        votes = json.loads(path.read_text())
        if set(votes) != {str(j) for j in range(min(300, size - start))} or any(
            v not in range(4) for v in votes.values()
        ):
            raise ValueError(f"Invalid or missing scores in {path}")
        result.update({start + int(j): v for j, v in votes.items()})
    return result


def gold(folder: Path, name: str) -> None:
    rows = load(folder / name / "index.json")
    readers = [labels(folder / name, len(rows), reader) for reader in "abc"]
    keys = ("id", "text", "part") if name == "gold" else ("id", "text", "w", "reply", "src", "s")
    result = []
    for i, row in enumerate(rows):
        scores = [reader[i] for reader in readers]
        item = {key: row[key] for key in keys}
        item["votes"] = sum(v >= 2 for v in scores)
        if name == "gold":
            item["mean"] = sum(scores) / 3
        result.append(item)
    (folder / f"{name}_labels.json").write_text(json.dumps(result))
    put.remote("gold_l.parquet" if name == "gold" else "gold2.parquet", result)


def previous(folder: Path) -> list[Row]:
    targets = (0.0, 0.1, 0.9, 1.0)
    old = [{"text": x["text"], "target": targets[x["y"]], "weight": 1.0} for x in load(folder / "judged.json")]
    old.extend(
        {"text": pair[key], "target": value, "weight": 0.5}
        for pair in load(folder / "pairs.json")
        for key, value in (("bait", 0.8), ("fine", 0.05))
    )
    put.remote("t_old.parquet", old)
    return [{**x, "weight": 0.5} for x in old]


def build(folder: Path, final: bool) -> None:
    rows = load(folder / "read3/index.json")
    votes = labels(folder / "read3", len(rows))
    held = [rows[i] for i in votes if i // 300 in DEV]
    excluded = {x["a"] for x in held}
    if final:
        held += load(folder / "gold2/index.json")
        excluded.update(x["a"] for x in held)
        more = load(folder / "read4/index.json")
        votes.update({len(rows) + i: v for i, v in labels(folder / "read4", len(more)).items()})
        rows += more
        texts = [x["text"] for x in held + load(folder / "gold.json")]
        print("sealed", seal.remote(sorted(a for a in excluded if a), texts))
    else:
        gold(folder, "gold")
        gold(folder, "gold2")
        counts = Counter(x["k"] for x in rows)
        # Original reader lists predate the counts file.
        counts_file = folder / "read3/counts.json"
        sizes = json.loads(counts_file.read_text()) if counts_file.exists() else {"hi": 3370, "mid": 3746, "lo": 21069}
        dev = []
        for i, v in votes.items():
            if i // 300 in DEV:
                row = rows[i]
                weight = sizes[row["k"]] / counts[row["k"]]
                dev.append(
                    {
                        "text": row["text"],
                        "reply": row["reply"],
                        "src": row["src"],
                        "id": i,
                        "score": v,
                        "votes": 2 if v >= 2 else 0,
                        "w": weight,
                        "s": row["s"],
                    }
                )
        put.remote("dev.parquet", dev)

    targets = (0.0, 0.08, 0.92, 1.0)
    read = [
        {"text": rows[i]["text"], "target": targets[v], "weight": 1.0}
        for i, v in votes.items()
        if rows[i]["a"] not in excluded
    ]
    ids = {x["id"] for x in rows}
    files = JUDGED + (["j26_t.parquet"] if final else [])
    soft = [
        {"text": x["text"], "target": min(1.0, x["p2"] + x["p3"] + 0.08 * x["p1"]), "weight": 1.0}
        for name in files
        for x in get.remote(name, ["id", "text", "a", "p1", "p2", "p3"])
        if x["id"] not in ids and x["a"] not in excluded
    ]
    suffix = "2" if final else ""
    for key, values in (("llm", soft), ("read", read), ("mix", read + previous(folder))):
        print(key, put.remote(f"t_{key}{suffix}.parquet", values))


@app.function(image=worker(tables), volumes=mounts, memory=16384)
def seal(authors: list[str], texts: list[str]) -> int:
    import pandas as pd

    volume.reload()
    pool = pd.read_parquet(root / "pool.parquet", columns=["id", "a", "text"])
    ids = pool.id[pool.a.isin(set(authors)) | pool.text.isin(set(texts))].tolist()
    (root / "sealed_ids.json").write_text(json.dumps([int(i) for i in ids]))
    volume.commit()
    return len(ids)


@app.function(image=worker(tables), volumes=mounts, memory=24576)
def choose() -> int:
    """Ask the expensive teacher about likely positives and a sample of everything else."""
    import pandas as pd

    volume.reload()
    scores = pd.read_parquet(root / "z/mbpool.parquet")
    scores = scores[~scores.id.isin(json.loads((root / "sealed_ids.json").read_text()))]
    rest = scores[scores.z <= -3].sample(120000, random_state=2)
    chosen = pd.concat([scores[scores.z > -3], rest]).sample(frac=1, random_state=3)
    pool = pd.read_parquet(root / "pool.parquet", columns=["id", "text"])
    ask = pool[pool.id.isin(chosen.id)].sample(frac=1, random_state=4)
    ask.to_parquet(root / "ask.parquet")
    volume.commit()
    return len(ask)


@app.local_entrypoint()
def main(data: str, step: str) -> None:
    folder = Path(data)
    if step == "first":
        first(folder)
    elif step == "second":
        second(folder)
    elif step in ("initial", "final"):
        build(folder, step == "final")
    elif step == "choose":
        print(choose.remote())
    else:
        raise ValueError(step)
