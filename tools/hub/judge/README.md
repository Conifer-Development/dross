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
copy-paste advice. They give a second look at posts the small model in the
[Dross](https://github.com/Conifer-Development/dross) extension is unsure of. You run them on your own server.

**This is not an AI detector.** It judges how a post reads, not who or what wrote it. People write slop, and AI can write good
posts.

| Folder | What it is |
| --- | --- |
| `gemma/` | LoRA adapter and scoring head for `google/gemma-4-31B`. Reads the post, its quote, picture count and earlier posts |
| `qwen/` | LoRA adapter and scoring head for `Qwen/Qwen3.8-27B`. Reads the post's text alone |
| `seen_format.py` | Builds the prompt all results here were measured with. Other wording gives other scores |

The base models aren't included. Both are Apache 2.0.

## Use it

The server and its settings are in [judge](https://github.com/Conifer-Development/dross/tree/main/judge). It needs one H100 in FP8, or
an H200 in full precision. The score of a post is the mean of both models' standardized logits:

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

AI readers (Opus, Neon and, for three of the four sets, Astra) judged the posts by
[the compass](https://github.com/Conifer-Development/dross/blob/main/docs/COMPASS.md).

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

Opus and Neon scored English posts from 0 to 3 by the compass. Each model learned the mean of the two scores in three passes (LoRA rank
32, learning rate 0.0001): Qwen from about 19,000 posts, and Gemma from the same and about 6,000 more that were judged with their
surroundings. Gemma's training text also named the account and whom a reply was to. Dross sends neither, and every result here is without them. Emoji and layout were
varied for Gemma, so they hardly change its scores. The posts come from public collections on Hugging Face, some of which state no
license. The posts and verdicts aren't published, because the posts belong to their authors.
