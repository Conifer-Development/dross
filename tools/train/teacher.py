"""Fine-tune a Qwen judge, then reuse its adapter and scalar head for labeling."""

from typing import Any

import modal

from common import (
    batches,
    evaluation,
    mounts,
    report,
    root,
    save_scores,
    training,
    volume,
    worker,
)

app = modal.App("dross-teacher")
image = training.pip_install("torchvision", "peft", "accelerate").env(
    {"HF_HOME": "/tmp/hfh", "HF_HUB_CACHE": "/v/hf/hub", "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True"}
)
MODELS = {"q4": "Qwen/Qwen3-4B", "q8c": "Qwen/Qwen3-8B"}
ASK = (
    "Would people who want a good feed be glad this X post was hidden (engagement farming, bait, hype, "
    "empty listicle or aphorism, disguised ad, staged story, spam)?\n\nPost:\n"
)


def prompt(text: str) -> str:
    return ASK + text[:1500] + "\n\nVerdict:"


def forward(model: Any, head: Any, tokenizer: Any, texts: list[str], training_mode: bool) -> Any:
    """Read the last non-padding token, keeping the linear head in float32."""
    import torch

    tokens = tokenizer(
        [prompt(t) for t in texts], padding=True, truncation=True, max_length=320, return_tensors="pt"
    ).to("cuda")
    with torch.autocast("cuda", dtype=torch.bfloat16, enabled=training_mode):
        hidden = model(input_ids=tokens.input_ids, attention_mask=tokens.attention_mask).last_hidden_state
    return head(hidden[torch.arange(len(texts)), tokens.attention_mask.sum(1) - 1].float())[:, 0]


def save(tag: str, model: Any, head: Any) -> None:
    import torch

    path = root / "m" / tag
    model.save_pretrained(path)
    torch.save(head.state_dict(), path / "head.pt")
    volume.commit()


@app.function(image=worker(image), gpu="A100-40GB", volumes=mounts, timeout=7200, cpu=4, memory=49152)
def tune(tag: str) -> None:
    import numpy as np
    import pandas as pd
    import torch
    from peft import LoraConfig, get_peft_model
    from transformers import AutoModel, AutoTokenizer

    volume.reload()
    seed = 0 if tag == "q4" else 1
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    tokenizer = AutoTokenizer.from_pretrained(MODELS[tag])
    tokenizer.padding_side = "right"
    tokenizer.pad_token = tokenizer.pad_token or tokenizer.eos_token
    base = AutoModel.from_pretrained(MODELS[tag], dtype=torch.bfloat16, attn_implementation="sdpa")
    base = getattr(base, "language_model", base)
    base.config.use_cache = False
    base.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
    base.enable_input_require_grads()
    names = {n.split(".")[-1] for n, m in base.named_modules() if isinstance(m, torch.nn.Linear)}
    targets = names & {
        "q_proj",
        "k_proj",
        "v_proj",
        "o_proj",
        "gate_proj",
        "up_proj",
        "down_proj",
        "in_proj",
        "out_proj",
    }
    config = LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, target_modules=sorted(targets))
    model = get_peft_model(base, config).cuda()
    head = torch.nn.Linear(model.config.hidden_size, 1).cuda()
    torch.nn.init.zeros_(head.weight)
    suffix = "" if tag == "q4" else "2"
    for name, epochs, rate in ((f"t_llm{suffix}.parquet", 1, 1e-4), (f"t_mix{suffix}.parquet", 2, 5e-5)):
        data = pd.read_parquet(root / name)
        texts = data.text.tolist()
        targets = data.target.values.astype("float32")
        weights = data.weight.values.astype("float32")
        steps = epochs * len(texts) // 16
        params = [p for p in model.parameters() if p.requires_grad]
        optimizer = torch.optim.AdamW(
            [{"params": params, "lr": rate}, {"params": head.parameters(), "lr": rate * 5}], weight_decay=0.01
        )
        step = 0
        model.train()
        while step < steps:
            for batch in batches(texts, 16, rng):
                if step >= steps:
                    break
                scale = min(1, (step + 1) / (0.05 * steps + 1)) * max(0.02, 1 - step / steps)
                for group, lr in zip(optimizer.param_groups, (rate, rate * 5)):
                    group["lr"] = lr * scale
                logits = forward(model, head, tokenizer, [texts[i] for i in batch], True)
                loss = torch.nn.functional.binary_cross_entropy_with_logits(
                    logits,
                    torch.tensor(targets[batch], device="cuda"),
                    weight=torch.tensor(weights[batch], device="cuda"),
                )
                loss.backward()
                torch.nn.utils.clip_grad_norm_(params, 1.0)
                optimizer.step()
                optimizer.zero_grad(set_to_none=True)
                step += 1
                if step % 500 == 0:
                    print(name, step, steps, flush=True)
                    save(tag + "-partial", model, head)
        save(tag + "-partial", model, head)
    model.eval()
    for name in evaluation[:2] if tag == "q4" else evaluation:
        data = pd.read_parquet(root / name)
        texts = data.text.tolist()
        order = np.argsort([len(t) for t in texts])
        scores = np.zeros(len(data), "float32")
        with torch.inference_mode():
            for i in range(0, len(data), 96):
                batch = order[i : i + 96]
                scores[batch] = forward(model, head, tokenizer, [texts[j] for j in batch], True).cpu().numpy()
        save_scores(tag, name, data, scores)
        report(name, scores, data)
    save(tag, model, head)


def score_chunk(model: Any, head: Any, tokenizer: Any, texts: list[str]) -> Any:
    """Use a token budget so a batch of short posts can be larger."""
    import numpy as np
    import torch

    pad = tokenizer.pad_token_id or tokenizer.eos_token_id
    tokens = tokenizer([prompt(x) for x in texts], truncation=True, max_length=320)["input_ids"]
    lengths = np.array([len(x) for x in tokens])
    order = np.argsort(lengths)
    scores = np.zeros(len(texts), "float32")
    offset = 0
    while offset < len(order):
        longest = int(lengths[order[min(offset + 383, len(order) - 1)]])
        size = min(384, max(16, 36000 // longest))
        batch = order[offset : offset + size]
        width = int(lengths[batch].max())
        ids = torch.full((len(batch), width), pad)
        mask = torch.zeros(len(batch), width, dtype=torch.long)
        for i, j in enumerate(batch):
            ids[i, : lengths[j]] = torch.tensor(tokens[j])
            mask[i, : lengths[j]] = 1
        hidden = model(input_ids=ids.cuda(), attention_mask=mask.cuda(), use_cache=False).last_hidden_state
        last = hidden[torch.arange(len(batch)), torch.from_numpy(lengths[batch] - 1)]
        scores[batch] = head(last.float())[:, 0].cpu().numpy()
        offset += len(batch)
    return scores


@app.function(image=worker(image), gpu="A100-40GB", volumes=mounts, timeout=10800, cpu=6, memory=49152, retries=2)
def label(tag: str, part: int) -> int:
    import numpy as np
    import pandas as pd
    import torch
    from peft import PeftModel
    from transformers import AutoModel, AutoTokenizer

    volume.reload()
    tokenizer = AutoTokenizer.from_pretrained(MODELS[tag])
    base = AutoModel.from_pretrained(MODELS[tag], dtype=torch.bfloat16, attn_implementation="sdpa")
    model = PeftModel.from_pretrained(base, root / "m" / tag).merge_and_unload().cuda().eval()
    head = torch.nn.Linear(model.config.hidden_size, 1).cuda()
    head.load_state_dict(torch.load(root / "m" / tag / "head.pt"))
    if tag == "q4":
        tokenizer.padding_side = "right"
        tokenizer.pad_token = tokenizer.pad_token or tokenizer.eos_token
        start = 42000 + 39000 * part
        data = pd.read_parquet(root / "lab.parquet").iloc[start : start + 39000]
        path = root / f"z/q4_lab_{part}.parquet"
        texts = data.text.tolist()
        order = np.argsort([len(x) for x in texts])
        scores = np.full(len(data), np.nan, "float32")
        if path.exists():
            scores = pd.read_parquet(path).z.to_numpy(copy=True)
        offset = 0
        with torch.inference_mode():
            while offset < len(order):
                length = len(texts[order[min(offset + 511, len(order) - 1)]])
                size = 512 if length < 200 else 256 if length < 500 else 128
                batch = order[offset : offset + size]
                if np.isnan(scores[batch]).any():
                    scores[batch] = forward(model, head, tokenizer, [texts[j] for j in batch], False).cpu().numpy()
                offset += size
                if offset % 8192 == 0 or offset >= len(order):
                    pd.DataFrame({"id": data.id.values, "z": scores}).to_parquet(path)
                    volume.commit()
        return len(data)

    model.config.use_cache = False
    size = 430000 // 6 + 1
    data = pd.read_parquet(root / "ask.parquet").iloc[part * size : min(430000, (part + 1) * size)]
    path = root / f"z/ask_{part}.parquet"
    done = pd.read_parquet(path) if path.exists() else pd.DataFrame({"id": [], "z": []})
    data = data[~data.id.isin(done.id)]
    with torch.inference_mode():
        for start in range(0, len(data), 16384):
            chunk = data.iloc[start : start + 16384]
            scores = score_chunk(model, head, tokenizer, chunk.text.tolist())
            done = pd.concat([done, pd.DataFrame({"id": chunk.id.values, "z": scores})])
            done.to_parquet(path)
            volume.commit()
    return len(done)


@app.local_entrypoint()
def main(tag: str, step: str) -> None:
    if tag not in MODELS:
        raise ValueError(tag)
    if step == "train":
        tune.remote(tag)
    elif step == "label":
        print(list(label.starmap([(tag, i) for i in range(2 if tag == "q4" else 6)])))
    else:
        raise ValueError(step)
