"""Build the public training pool and reserve the first test authors."""

import glob
import json
import re
from pathlib import Path
from typing import Any
from urllib.request import urlretrieve

import modal

from common import Row, mounts, root, tables, volume, worker

app = modal.App("dross-collect")
image = tables.pip_install("duckdb==2.0.1", "fasttext-langdetect==1.0.5", "numpy<2").run_commands(
    """python -c "from ftlangdetect import detect; detect('hello there friend',low_memory=True)" """
)
SOURCE = "https://huggingface.co/datasets/"

# Keep the source column mapping used for the original view-count strata.
GENERAL = """
select * from (
    select cast(link as varchar) as link, text, username as a, date as d, search_term as term,
           len(coalesce("replying-to",[]))>0 as reply, ("quoted-post" is not null) as quote,
           comments as replies, retweets as rts, quotes as likes, likes as views,
           len(coalesce(pictures,[]))>0 as pic, row_number() over (partition by username order by hash(link)) rn
    from '/tmp/a.parquet'
    where not coalesce("is-retweet",false) and length(text) between 20 and 4000 and date like '%2026%'
) where rn=1 qualify row_number() over (partition by term order by hash(link)) <= 150
"""
TECH = """
select cast(tweet_id as varchar) link, full_text as text, username a, created_at d, '' as term,
       reply_to_tweet_id is not null as reply, quoted_tweet_id is not null as quote, null::bigint replies,
       retweet_count rts, favorite_count likes, null::bigint as views, false as pic
from '/tmp/a.parquet'
where created_at>='2026' and full_text not like 'RT @%' and length(full_text) between 20 and 4000
qualify row_number() over (partition by username order by hash(tweet_id))<=8
"""


def english(text: str) -> bool:
    from ftlangdetect import detect

    sample = re.sub(r"https?://\S+|[@#]\S+", "", text).replace("\n", " ").strip()
    if len(sample.split()) < 3:
        return False
    result = detect(sample[:300], low_memory=True)
    return result["lang"] == "en" and result["score"] > 0.6


@app.function(image=worker(image), volumes=mounts, cpu=4, memory=16384, timeout=1500, max_containers=25, retries=1)
def collect(index: int) -> int:
    """Each worker writes its own shard so interrupted downloads can be retried."""
    import duckdb

    if index < 73:
        source = f"SinclairSchneider/tweets_sample_2026/resolve/main/data/train-{index:05d}-of-00073.parquet"
        name, kind, query = f"gen{index:02d}", "gen26", GENERAL
    elif index == 73:
        source = "Rabrg/community-archive/resolve/main/enriched_tweets.parquet"
        name, kind, query = "tech", "tech26", TECH
    else:
        dataset = ("gsjcm/x_dataset_28", "bdkzk/x_dataset_204")[index - 74]
        source = f"{dataset}/resolve/main/data/train-DataEntity_chunk_99.parquet"
        name, kind, query = f"y25{index - 74}", "gen25", "select * from '/tmp/a.parquet' using sample 200000 rows"
    path = root / "raw" / f"{name}.parquet"
    path.parent.mkdir(exist_ok=True)
    if path.exists():
        return 0
    urlretrieve(SOURCE + source, "/tmp/a.parquet")
    connection = duckdb.connect()
    if kind == "gen26":
        connection.execute("set threads=4")
    data = connection.execute(query).df()
    if kind == "gen25":
        data = data[data.text.str.len().between(20, 4000)].drop_duplicates("text")[["text"]]
    if kind == "gen26":
        data = data.drop(columns="rn")
    data = data[data.text.map(english)].copy()
    data["src"] = kind
    if kind == "gen26":
        data["text"] = data.text.str.replace(r" {2,}", "\n", regex=True)
    data.to_parquet(path)
    volume.commit()
    return len(data)


def strata(data: Any) -> tuple:
    general = data.src.eq("gen26")
    tech = data.src.eq("tech26")
    return general & ~data.reply & (data.views >= 1000), tech & ~data.reply, (general | tech) & data.reply


@app.function(image=worker(tables), volumes=mounts, cpu=4, memory=32768, timeout=900)
def draw() -> list[Row]:
    import pandas as pd

    volume.reload()
    data = pd.concat([pd.read_parquet(f) for f in glob.glob("/v/raw/*.parquet")], ignore_index=True)
    data["text"] = data.text.str.replace("&amp;", "&").str.replace("&lt;", "<").str.replace("&gt;", ">").str.strip()
    # The archive keeps reply handles that X omits from the displayed text.
    data["text"] = data.text.str.replace(r"^(@\w+\s+)+", "", regex=True)
    data = data[data.text.str.len() >= 20].copy()
    data["key"] = data.text.str.lower().str.replace(r"\W+", "", regex=True).str[:80]
    data = data.drop_duplicates("key").sample(frac=1, random_state=11).reset_index(drop=True)
    data["reply"] = data.reply.fillna(False).astype(bool)
    data["views"] = data.views.fillna(0)
    data["id"] = data.index
    parts = zip(strata(data), (600, 400, 200), ("general", "tech", "reply"))
    gold = pd.concat([data[mask].drop_duplicates("a").head(n).assign(part=part) for mask, n, part in parts])
    gold = gold.drop_duplicates("a").sample(frac=1, random_state=5)
    gold.to_parquet(root / "gold.parquet")
    pool = data[~(data.a.isin(gold.a) & data.a.notna()) & ~data.key.isin(gold.key)]
    popular, tech, replies = strata(pool)
    other = pool.src.eq("gen26") & ~pool.reply & (pool.views < 1000)
    lab = pd.concat(
        [
            pool[popular].head(50000),
            pool[tech].head(25000),
            pool[other].head(20000),
            pool[replies].head(15000),
            pool[pool.src.eq("gen25")].head(10000),
        ]
    )
    lab.sample(frac=1, random_state=6).to_parquet(root / "lab.parquet")
    pool.to_parquet(root / "pool.parquet")
    volume.commit()
    print("pool", len(pool), "lab", len(lab), "gold", len(gold))
    return gold[["id", "text", "part", "src", "views", "likes", "replies"]].to_dict("records")


@app.local_entrypoint()
def main(data: str) -> None:
    folder = Path(data)
    folder.mkdir(exist_ok=True, parents=True)
    print("new rows", sum(collect.map([73, 74, 75, *range(73)], order_outputs=False)))
    (folder / "gold.json").write_text(json.dumps(draw.remote(), default=str))
