---
license: mit
language: en
base_model: BAAI/bge-small-en-v1.5
pipeline_tag: text-classification
library_name: transformers
tags:
  - spam-detection
  - engagement-bait
  - social-media
  - browser
  - webassembly
model-index:
  - name: dross
    results:
      - task: { type: text-classification, name: Does this X post read like slop? }
        dataset: { type: private, name: "823 unseen public X posts from 2026, weighted" }
        metrics:
          - { type: recall, value: 0.857, name: "Slop marked (Balanced)" }
          - { type: false_positive_rate, value: 0.113, name: "Fine posts marked (Balanced)" }
          - { type: roc_auc, value: 0.926 }
---

# Dross

Models that say how much an English post on X **reads like slop**: engagement farming, hollow hype, spam and
copy-paste advice. [Dross](https://dross.conifer.build) is a free browser extension that cleans an X feed with the small one.

| | Size | Where it runs | Slop found when 2% of fine posts are marked | When 5% are |
| --- | --- | --- | --- | --- |
| **Dross**, the files on this page | 27 million weights | In the browser, as part of the extension | 56% | 79% |
| **[Dross large](large/README.md)**, in `large/` | Adapters for Gemma 4 31B and Qwen3.8 27B | On your own server, with about 120 GB of graphics memory | 89% | 96% |

Measured on 4,226 unseen English posts from 2026, half of them under 208 characters. AI readers judged them, not people. The extension
doesn't use the large models.

**These are not AI detectors.** They judge how a post reads, not who or what wrote it. People write slop, and AI can write
good posts.

The rest of this page is about the small model. [large/README.md](large/README.md) covers the large ones.

## Use it

```sh
pip install torch transformers huggingface_hub
hf download REPO --exclude "large/*" --local-dir dross && cd dross
python dross.py "Nobody is talking about this. Bookmark it and follow me for more."
```

```python
from dross import Dross

dross = Dross()
dross.score(["The bridge is closed until Monday."])  # one number a post, higher reads more like slop
dross.judge(["The bridge is closed until Monday."])  # "clear", "likely" or "fine"
```

The model cuts text in its own way, in `pieces.py`. It keeps emoji, line breaks and capitals as signs, and replaces links and
names. A standard BERT tokenizer gives wrong scores. It reads the first 126 pieces of a post, about 90 words.

| File | What it is |
| --- | --- |
| `model.safetensors`, `config.json` | The weights, for `transformers` |
| `vocab.txt`, `pieces.py` | The 14,000 pieces it knows, and how text is cut into them |
| `dross.py` | Loads and runs it |
| `model.bin` | The same model in 8 bits, 27.5 MB, as the extension ships it |
| `large/` | The two large models, with their own instructions, results and license |

## How well it works

823 public English posts from 2026 that the model never learned from. Three AI readers (Opus, Astra and Neon) judged each from its text
by [the compass](https://github.com/Conifer-Development/dross/blob/main/docs/COMPASS.md), and two votes of three made it slop. A
"good" post is one where two readers saw no weakness. Half are under 245 characters.

| Cut-off | Slop marked | Fine posts marked | Good posts marked |
| --- | --- | --- | --- |
| Relaxed, 1 | 67% | 6.7% | 4.2% |
| **Balanced, 0** | **86%** | **11%** | **6.6%** |
| Strict, −0.85 | 88% | 20% | 14% |

The figures are weighted to an ordinary mix, mostly technology, where 10% is slop. For Balanced the true ones are probably between 75
and 97% of slop and 4 and 10% of good posts. The cut-offs were chosen on 793 other unseen posts.

**Give it the whole post.** X shows about 280 characters of a long one and hides the rest behind "Show more". On 264 long slop posts,
Balanced marked 94% when it read everything and 80% when it read only the visible part. It also marked more of 344 fine long posts,
61% instead of 49%. Those were picked for being hard to judge, so expect far fewer in a real feed.

## Where it fails

- **Technology posts.** Launches, advice and product news look like farming. Most of its mistakes are there.
- **Slop without a request in it.** Alarm, "this is insane" openers and secondhand business stories often get through.
- **Posts under three words.** It learned from none that short. The extension doesn't ask it about those.
- **Other languages and other sites.** It only learned from English posts on X.
- **Whose judgment it is.** AI readers taught it and tested it, so it shares their taste. No human panel has checked it.
- **Who gets marked.** Nobody has measured whether it treats dialects or second-language English unfairly.

Use it to fold, sort or label posts for someone who can see the reason and undo it. Don't use it to punish accounts, to
decide what others may read, or as evidence about a person.

## How it was made

1. **Posts.** 3.3 million English posts from four public collections on Hugging Face: `SinclairSchneider/tweets_sample_2026`,
   `Rabrg/community-archive`, `gsjcm/x_dataset_28` and `bdkzk/x_dataset_204`. The last two are MIT. The first two state no
   license.
2. **Judgments.** The three AI readers scored about 6,100 posts by the same
   [rules](https://github.com/Conifer-Development/dross/blob/main/tools/train/rubric.md). A 35B language model scored 42,000 more.
3. **Teacher.** Qwen3-8B, fine-tuned on those, scored 430,000 posts. It catches about 90% of slop at 5% of fine posts.
4. **This model.** [BGE-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5) with its vocabulary cut to 14,000 pieces
   learned from the teacher, a faster model's scores for the remaining posts, and the readers' judgments.

The training code is in [tools/train](https://github.com/Conifer-Development/dross/tree/main/tools/train). The posts and their
judgments aren't published, because the posts belong to their authors. No test post is among the judged training posts. 29 of
the 2,400 have a near copy in the larger pool, and leaving them out changes the results by half a point at most.

## License

The small model is under the MIT License, like BGE-small-en-v1.5. See `NOTICE`. The large models are under Apache 2.0, see `large/`.
