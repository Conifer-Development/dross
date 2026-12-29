# Train Dross

The browser model learns which English posts **read like slop**. The original run used three AI readers
(Opus, Astra and Neon), a fast ModernBERT screen and an 8B Qwen teacher. Only the small encoder runs in the browser.

## Before starting

Use Python 3.12, uv and a Modal account with GPU access. Allow several hours plus reading time. The commands below
start paid jobs. The data stays in a private folder and a Modal volume. Posts and labels never go into the repo
because the posts belong to their authors. Use public data you have permission to process. Keep private feeds out.

Run from the repository root, then stay in this directory. Use a new volume and folder for each fresh draw.

```sh
cd tools/train
export DATA="$HOME/dross-data/run-01"
export DROSS_VOLUME=dross-run-01
mkdir -p "$DATA"
uvx modal setup
```

Supply three JSON arrays in `$DATA`. These are private inputs from earlier work. For a new corpus, prepare your own
using [the readers' rules](rubric.md). Keep these examples independent of the tests.

| File | Original input |
| --- | --- |
| `shots.json` | 28 ordered pairs of post text and integer score 0–3 for the judge |
| `judged.json` | 2,940 objects with `text` and integer score `y` from 0–3 |
| `pairs.json` | 450 objects with two strings, `bait` and `fine`, on the same subject |

## 1. Collect, judge and draw lists

Collection runs on CPUs. It downloads four public Hugging Face datasets, filters for English, removes near duplicates
and reserves the first test authors. The original pool held 3.3 million posts. The few-shot Qwen judge scores 42,000
of the 120,000 sampled posts on up to four A100 80 GB GPUs. Budget roughly an hour for this stage.

```sh
uvx modal run collect.py --data "$DATA"
uvx modal run judge.py --data "$DATA"
uvx modal run sets.py --data "$DATA" --step first
```

Give each reader only [rubric.md](rubric.md) and the assigned text file. Save the returned JSON beside it.
Each list starts numbering at zero.

- In `gold/` and `gold2/`, have all three readers judge each list independently. For `0.txt`, save
  `0.a.json`, `0.b.json` and `0.c.json`. Repeat for each list. The second test uses weights to correct for oversampling.
- In `read3/`, give lists 00–03 to Opus, 04–07 to Astra and 08–11 to Neon. Save one answer per list, e.g. `00.json`.
  Lists 02, 06 and 10 form the tuning set. The other lists supply training labels.

## 2. Train the screen and select a second round

The screen learns from judge probabilities, then reader scores and older examples. It scores the pool on four A10Gs.
A Qwen3-4B adapter scores the remaining 78,000 sample posts on two A100 40 GB GPUs. Allow roughly one to two hours.

```sh
uvx modal run sets.py --data "$DATA" --step initial
uvx modal run screen.py --step train
uvx modal run screen.py --step score
uvx modal run teacher.py --tag q4 --step train
uvx modal run teacher.py --tag q4 --step label
uvx modal run sets.py --data "$DATA" --step second
```

Have the readers score `read4/` as for `read3/`. This round favors posts near the 4B model's decision boundary.

## 3. Train the teacher

Combine both rounds, give older examples half weight and seal tuning and test authors and texts against pool training.
Train Qwen3-8B with LoRA on one A100 40 GB. Draw posts with screen logits above −3 plus 120,000 others.
Score the first 430,000 after shuffling, in six parallel A100 40 GB jobs. Allow roughly one to two hours.

```sh
uvx modal run sets.py --data "$DATA" --step final
uvx modal run teacher.py --tag q8c --step train
uvx modal run sets.py --data "$DATA" --step choose
uvx modal run teacher.py --tag q8c --step label
```

## 4. Train and export the browser model

Build a 14,000-piece vocabulary on CPUs. Train BGE-small for six epochs on one A100 40 GB, preferring teacher
scores wherever available and mixing in reader labels. Budget roughly an hour. Export writes `g12.bin` and
`g12.json` under `$DATA`. The JSON holds token IDs and PyTorch scores and replaces `tests/network.json`.

```sh
uvx modal run browser.py --data "$DATA" --step prep
uvx modal run browser.py --data "$DATA" --step train
uvx modal run browser.py --data "$DATA" --step export
uvx modal run cuts.py --tag g12
```

The masked-token run did no better than `g12`, so it is optional. To repeat it, add
`--tag h12` to the train, export and cut-off commands.

## 5. Check fixed cut-offs

Choose cut-offs from the weighted tuning table alone. The following CPU command checks the original cut-offs on
both tests in a few minutes. It reports the share of slop caught, the share of fine posts wrongly marked and median
post length. Two or three votes count as slop, zero as fine. One vote is left out. These are model scores before
the extension combines them with page signals.

```sh
uvx modal run cuts.py --tag g12 --cuts=0.7,0,-0.85,-1.5,-2
```

Those are the cut-offs of 0.4.0. The ones in `extension/src/model.ts` were chosen later by [the compass](../../docs/COMPASS.md), on
posts left out of every step above. Posts in the pool are no use for that: the model is surer of them than of new ones.

For an interrupted scoring job, rerun the same command with the same volume. Completed batches are reused.
Training saves intermediate weights. Rerunning a training command starts training over.
Keep the original volume to preserve the draw.
Upstream data, the unseeded 2025 sample, file order and GPU arithmetic can change a fresh run.

## Ordinary posts, for personal marks

Each new model needs a new `extension/ordinary.bin`: how the model sees about 900 public posts, without their text. Dross uses it
to keep one person's marks from changing how it reads everything else. Take a list of `{ "text": … }`, about half of it hard cases that
readers called fine, a third ordinary posts, and the rest slop. None may be in the tests. From the repository root:

```sh
node tools/train/ordinary.mjs "$DATA/ordinary.json"
npm run test:taste
```
