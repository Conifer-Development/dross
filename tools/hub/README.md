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
        dataset: { type: private, name: "1,200 public X posts from 2026, even draw" }
        metrics:
          - { type: recall, value: 0.759, name: "Slop marked (Balanced)" }
          - { type: false_positive_rate, value: 0.047, name: "Fine posts marked (Balanced)" }
          - { type: roc_auc, value: 0.955 }
      - task: { type: text-classification, name: Does this X post read like slop? }
        dataset: { type: private, name: "1,200 public X posts from 2026, unseen authors, weighted" }
        metrics:
          - { type: recall, value: 0.793, name: "Slop marked (Balanced)" }
          - { type: false_positive_rate, value: 0.039, name: "Fine posts marked (Balanced)" }
          - { type: roc_auc, value: 0.932 }
---

# Dross

A small English model that says how much a post on X **reads like slop**: engagement farming, hollow hype, spam and
copy-paste advice. It has 27 million weights and runs inside a browser. It is the model in the
[Dross](https://github.com/Conifer-Development/dross) extension, which cleans an X feed without sending any post anywhere.

**It is not an AI detector.** It judges how a post reads, not who or what wrote it. People write slop, and AI can write
good posts.

## Use it

```sh
pip install torch transformers huggingface_hub
hf download REPO --local-dir dross && cd dross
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

## How well it works

Two sets of 1,200 public English posts from 2026. Three AI readers (Opus, Astra and Neon) judged each post from its text, and
two votes of three made it slop. Posts with one vote are left out. Neither set was used for training or for choosing
cut-offs. Half of the posts are under about 220 characters.

| Cut-off | Set | Slop marked | Fine posts marked |
| --- | --- | --- | --- |
| Relaxed, −0.85 | first | 65% | 2.0% |
| | second | 69% | 2.1% |
| **Balanced, −1.5** | first | **76%** | **4.7%** |
| | second | **79%** | **3.9%** |
| Strict, −2 | first | 82% | 7.9% |
| | second | 88% | 6.5% |

The first set holds 83 slop posts, so its figures can be about 9 points off either way. The second is weighted back to an
ordinary mix, where about 8% of posts are slop. These are the model's own numbers, in the 8-bit form. The extension adds rules
and does slightly better.

## Where it fails

- **Technology posts.** It marks about 8% of the fine ones, twice the usual share. Launches and advice look like farming.
- **Old tweets.** On tweets from before chatbots, the extension marks about 8%, nearly all of them because of this model. Of 45
  marked ones, about 20 were mistakes, often short posts with a hashtag.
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

MIT, like BGE-small-en-v1.5. See `NOTICE`.
