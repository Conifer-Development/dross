"""Gather what the Hugging Face page holds: python tools/hub/gather.py <small> <large> <owner/name> <out>

<small> holds model.safetensors and config.json from tools/train/browser.py, which leaves them on the Modal volume under m/g12.
<large> holds gemma/ and qwen/, each with an adapter and a head, and their LICENSE and NOTICE. Upload the result with
`hf upload <owner/name> <out>`.
"""

import json
import shutil
import struct
import sys
from pathlib import Path

root = Path(__file__).parents[2]
trained, pair, name, out = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], Path(sys.argv[4])
out.mkdir(parents=True)

binary = (root / "extension/model.bin").read_bytes()
known, layers, _, size = struct.unpack("<4I", binary[:16])
pieces = binary[16 : 16 + size].decode()
config = json.loads((trained / "config.json").read_text())
if (len(pieces.split("\n")), config["vocab_size"], config["num_hidden_layers"]) != (known, known, layers):
    sys.exit("The trained folder is not the model in extension/model.bin")
config |= {"id2label": {"0": "slop"}, "label2id": {"slop": 0}, "bos_token_id": 2, "eos_token_id": 3}

(out / "vocab.txt").write_text(pieces, encoding="utf-8")
(out / "config.json").write_text(json.dumps(config, indent=2) + "\n")
(out / "README.md").write_text((root / "tools/hub/README.md").read_text().replace("REPO", name))
shutil.copy(trained / "model.safetensors", out)
for file in ("extension/model.bin", "tools/hub/dross.py", "tools/train/pieces.py", "LICENSE"):
    shutil.copy(root / file, out)
notice = (root / "NOTICE").read_text()
(out / "NOTICE").write_text(
    notice[notice.index("extension/model.bin was trained") :].replace("extension/model.bin", "This model", 1)
)

large = out / "large"
for model in ("gemma", "qwen"):
    (large / model).mkdir(parents=True)
    for file in ("adapter_config.json", "adapter_model.safetensors", "head.pt"):
        shutil.copy(pair / model / file, large / model)
for file in ("LICENSE", "NOTICE"):
    shutil.copy(pair / file, large)
shutil.copy(root / "LICENSE", large / "LICENSE-CODE")
for file in ("model.py", "prompts.py", "seen_format.py"):
    shutil.copy(root / "judge" / file, large)
(large / "README.md").write_text((root / "tools/hub/judge/README.md").read_text().replace("REPO", name))
print(f"{name} is ready in {out}")
