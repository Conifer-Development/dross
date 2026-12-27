"""Score English X posts with the Dross model: how much does each read like slop, spam or engagement farming?

pip install torch transformers huggingface_hub
python dross.py "Nobody is talking about this. Bookmark it and follow me for more."
"""

import sys
from pathlib import Path

import torch
from transformers import AutoModelForSequenceClassification

from pieces import read

# Cut-offs the browser extension uses, chosen on posts that neither training nor the tests used.
MARK = {"relaxed": -0.85, "balanced": -1.5, "strict": -2.0}
REMOVE = {"relaxed": 0.7, "balanced": 0.0, "strict": -0.85}


class Dross:
    def __init__(self, folder: str | Path = Path(__file__).parent):
        folder = Path(folder)
        pieces = (folder / "vocab.txt").read_text(encoding="utf-8").split("\n")
        self.vocab = {piece: i for i, piece in enumerate(pieces)}
        self.model = AutoModelForSequenceClassification.from_pretrained(folder).eval()

    @torch.inference_mode()
    def score(self, posts: list[str], batch: int = 64) -> list[float]:
        """One number a post, before any sigmoid. Higher reads more like slop. Compare it with MARK and REMOVE."""
        scores = []
        for start in range(0, len(posts), batch):
            rows = [read(post, self.vocab) for post in posts[start : start + batch]]
            ids = torch.zeros(len(rows), max(map(len, rows)), dtype=torch.long)
            for i, row in enumerate(rows):
                ids[i, : len(row)] = torch.tensor(row)
            mask = (ids > 0).long()
            scores += self.model(input_ids=ids, attention_mask=mask).logits[:, 0].tolist()
        return scores

    def judge(self, posts: list[str], strictness: str = "balanced") -> list[str]:
        """ "clear", "likely" or "fine" for each post."""
        mark, remove = MARK[strictness], REMOVE[strictness]
        return ["clear" if s >= remove else "likely" if s >= mark else "fine" for s in self.score(posts)]


if __name__ == "__main__":
    posts = sys.argv[1:] or [line.strip() for line in sys.stdin if line.strip()]
    dross = Dross()
    for post, score, verdict in zip(posts, dross.score(posts), dross.judge(posts)):
        print(f"{score:6.2f}  {verdict:6s}  {post[:100]}")
