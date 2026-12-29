---
license: apache-2.0
language: en
base_model:
  - google/gemma-4-31B
  - Qwen/Qwen3.8-27B
pipeline_tag: text-classification
library_name: peft
tags:
  - lora
  - spam-detection
  - engagement-bait
  - social-media
---

# Dross judge

Two large models that together say how much a post on X **reads like slop**: engagement farming, hollow hype, spam and
copy-paste advice. They give a second look at posts that the small model in Dross, a browser extension for X, is unsure of. You run
them on your own server.

**This is not an AI detector.** It judges how a post reads, not who or what wrote it. People write slop, and AI can write good
posts.

| Folder | What it is |
| --- | --- |
| `gemma/` | LoRA adapter and scoring head for `google/gemma-4-31B`. Reads the post, its quote, picture count and earlier posts |
| `qwen/` | LoRA adapter and scoring head for `Qwen/Qwen3.8-27B`. Reads the post's text alone |
| `seen_format.py` | Builds the prompt all results here were measured with. Other wording gives other scores |
| `model.py`, `prompts.py` | Load both and score posts |

The base models aren't included. Both are Apache 2.0.

## Use it

You need about 120 GB of graphics memory, such as one H200, or two 80 GB cards with `device=1` for the second model.

```sh
pip install torch==2.16.0 transformers==5.27.1 peft==0.22.0 flash-linear-attention==0.6.2 huggingface_hub
hf download REPO --local-dir dross-judge && cd dross-judge
```

```python
from huggingface_hub import snapshot_download
from model import Ensemble, TorchScorer

gemma = snapshot_download("google/gemma-4-31B", revision="5bbc2fb1c1b2c611d06e3d9f23c170ba21659d89")
qwen = snapshot_download("Qwen/Qwen3.8-27B", revision="37561816e66b5b9153b1b64c10968c18c1e6f4a0")
judge = Ensemble(
    [TorchScorer("gemma", gemma, reads="context"), TorchScorer("qwen", qwen, reads="text")],
    [(-0.6875, 1.8736), (-0.8438, 1.9926)],  # center and scale of each model
)
judge([
    "My train was late.",
    {"text": "Found the reason.", "quoted": "Signal failure", "pictures": 1, "earlier": ["Still stuck here."]},
])  # one number a post, higher reads more like slop
```

A post needs only its text. `quoted` is the text of a quoted post, `pictures` a count from 1 to 4, and `earlier` up to five older posts
by the same author, newest first. Leave out what you don't know. The score is the mean of the two standardized logits:

`((gemma + 0.6875) / 1.8736 + (qwen + 0.8438) / 1.9926) / 2`

| Cut-off | Good posts above it, our estimate | Slop above it, our estimate |
| --- | --- | --- |
| 0.34 | 1% | 82% |
| -0.12 | 3% | 92% |
| -0.36 | 5% | 95% |

## How well it works

Measured once on 4,226 public English posts from 2026 that it never learned from, 650 of them slop. Half are under 208 characters.
The results are weighted to an ordinary mix with 4.3% slop. Removing starts at 0.34 and marking at -0.12.

| | Slop marked | Slop removed | Fine posts marked | Fine posts removed |
| --- | --- | --- | --- | --- |
| Dross on the device | 83% | 57% | 6.4% | 2.1% |
| With a second look at 1 post in 5 | 85% | 75% | 1.9% | 0.8% |
| These two models on every post | 89% (85-92) | 79% (73-84) | 2.1% | 0.8% |

AI readers (Opus, Neon and, for three of the four sets, Astra) judged the posts by one written guide.
Its test: what does the reader still have if they never click, reply or follow? When the text can't settle it, the post counts as fine.

**All of this is on whole posts.** X shows about 280 characters of a long post and hides the rest behind "Show more". Give the
models the whole text: how they do on the visible part alone isn't measured, and the small model in Dross does clearly worse on it.

## Where it fails

- **Whose judgment it is.** Opus and Neon taught it and were among those who tested it, so it shares their taste. No human has checked the
  verdicts.
- **New trends.** Its newest posts are from July 2026. It gets worse on newer posts unless it learns from some.
- **Other languages and other sites.** It only learned from English posts on X.
- **Who gets marked.** Nobody has measured whether it treats dialects or second-language English unfairly.
- **Earlier posts sway it.** With them it partly judges the account and not just the post.

Use it to fold, sort or label posts for someone who can see the reason and undo it. Don't use it to punish accounts, to decide
what others may read, or as evidence about a person.

## How it was made

Opus and Neon scored English posts from 0 to 3 by the same guide. Each model learned the mean of the two scores in three passes (LoRA rank
32, learning rate 0.0001): Qwen from about 19,000 posts, and Gemma from the same and about 6,000 more that were judged with their
surroundings. Gemma's training text also named the account and whom a reply was to. Dross sends neither, and every result here is without them. Emoji and layout were
varied for Gemma, so they hardly change its scores. The posts come from public collections on Hugging Face, some of which state no
license. The posts and verdicts aren't published, because the posts belong to their authors.

## License

The adapters and heads are under Apache 2.0, like the models they build on. The Python files are under the MIT License, © 2026 Conifer.
