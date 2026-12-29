"""Last-token Dross checkpoints (the start/main.py training contract)."""

import gc
import json
import math
import os
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
import torch
from peft import PeftModel
from transformers import AutoModel, AutoTokenizer
from transformers.utils import logging as hf_logging

from prompts import Prompt

hf_logging.set_verbosity_error()


class Inputs(Prompt):
    def __init__(self, base, reads="text"):
        tk = AutoTokenizer.from_pretrained(base)
        tk.pad_token = tk.pad_token or tk.eos_token
        self.pad = tk.pad_token_id
        super().__init__(tk, reads)


def head(path):
    state = torch.load(Path(path) / "head.pt", map_location="cpu", weights_only=True)
    mod = torch.nn.Linear(state["weight"].shape[1], 1)
    mod.load_state_dict(state)
    return mod.eval().requires_grad_(False)


def base_name(adapter):
    with open(Path(adapter) / "adapter_config.json") as f:
        name = json.load(f).get("base_model_name_or_path")
    # PEFT on a detached text submodule may write null. Only infer for
    # lab controls whose provenance is known; otherwise require explicit base.
    if name and name != "None":
        return name
    return {"base_qwen27": "Qwen/Qwen3.8-27B", "base_gemma31": "google/gemma-4-31B"}[
        Path(adapter).name
    ]


def load_net(adapter, base, device, merge=True):
    model = AutoModel.from_pretrained(
        base, dtype=torch.bfloat16, attn_implementation="sdpa", device_map={"": device}
    )
    net = getattr(model, "language_model", model)
    net.config.use_cache = False
    net = PeftModel.from_pretrained(net, adapter)
    if merge:
        net = net.merge_and_unload()
    return net.requires_grad_(False).eval()


def compress(net, mode):
    if mode == "bf16":
        return
    if mode == "nf4":
        from bitsandbytes.nn import Linear4bit, Params4bit

        # Freeze the list of names, not modules, so weights can be released.
        layers = [
            k
            for k, m in net.named_modules()
            if type(m) is torch.nn.Linear and min(m.weight.shape) >= 512 and m.in_features % 64 == 0
        ]
        for k in layers:
            m = net.get_submodule(k)
            dst = Linear4bit(
                m.in_features,
                m.out_features,
                bias=m.bias is not None,
                compute_dtype=torch.bfloat16,
                quant_type="nf4",
                compress_statistics=False,
                device="meta",
            )
            dst.weight = Params4bit(
                m.weight.detach(),
                requires_grad=False,
                quant_type="nf4",
                blocksize=64,
                compress_statistics=False,
                module=dst,
            )
            dst.bias = m.bias
            dst = dst.to(m.weight.device).eval()
            net.set_submodule(k, dst)
        return
    raise ValueError("unsupported torch precision")


class TorchScorer:
    def __init__(self, adapter, base=None, device=0, precision="bf16", tokens=8192, merge=True, reads="text"):
        base = base or base_name(adapter)
        self.inputs = Inputs(base, reads)
        self.device = torch.device("cuda", device)
        self.proj = head(adapter).to(self.device)
        self.tokens = int(tokens)
        if self.tokens < self.inputs.max_length:
            raise ValueError("TOKENS must fit the configured prompt")
        if precision == "stream_nf4":
            from stream import stream_nf4

            if not merge:
                raise ValueError("stream_nf4 requires merging")
            self.net = stream_nf4(base, adapter, self.device)
        else:
            self.net = load_net(adapter, base, device, merge)
            compress(self.net, precision)
        gc.collect()
        torch.cuda.empty_cache()

    @torch.inference_mode()
    def __call__(self, texts):
        ids = self.inputs(texts)
        order = sorted(range(len(ids)), key=lambda i: -len(ids[i]))
        z = torch.empty(len(ids), device=self.device)
        while order:
            n = len(ids[order[0]])
            take = min(len(order), self.tokens // n)
            # Bound pad waste for mixed-length feeds without fragmenting tiny batches.
            while take > 8 and len(ids[order[take - 1]]) * 2 < n:
                take -= 1
            ix, order = order[:take], order[take:]
            x = torch.tensor(
                [ids[i] + [self.inputs.pad] * (n - len(ids[i])) for i in ix], device=self.device
            )
            lengths = torch.tensor([len(ids[i]) for i in ix], device=self.device)
            mask = (torch.arange(n, device=self.device) < lengths[:, None]).long()
            out = self.net(input_ids=x, attention_mask=mask, use_cache=False).last_hidden_state
            last = out[torch.arange(take, device=self.device), lengths - 1].float()
            z[ix] = self.proj(last).flatten()
            del out
        return z.cpu().tolist()


class Ensemble:
    def __init__(self, models, transforms=None):
        if not models:
            raise ValueError("empty ensemble")
        self.models = models
        self.transforms = transforms or [(0.0, 1.0)] * len(models)
        if len(models) != len(self.transforms) or any(
            not math.isfinite(c) or not math.isfinite(s) or s <= 0 for c, s in self.transforms
        ):
            raise ValueError("invalid logit transforms")

    def close(self):
        for model in reversed(self.models):
            if hasattr(model, "close"):
                model.close()

    def __call__(self, texts):
        predictions = [m(texts) for m in self.models]
        return [
            sum(
                (z - center) / scale
                for z, (center, scale) in zip(row, self.transforms, strict=True)
            )
            / len(row)
            for row in zip(*predictions, strict=True)
        ]


def build():
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA required")
    specs = json.loads(os.environ["MODELS"])
    transforms = [(float(s.pop("center", 0)), float(s.pop("scale", 1))) for s in specs]
    if os.getenv("ENGINE", "torch") == "vllm":
        from pooling import VScorer

        models = [VScorer(**s) for s in specs]
    elif os.getenv("ENGINE", "torch") == "torch":
        models = [TorchScorer(tokens=int(os.getenv("TOKENS", "8192")), **s) for s in specs]
    else:
        raise ValueError("unknown ENGINE")
    scorer = Ensemble(models, transforms)
    scores = scorer(["Warmup.", "A second sentence for padding."])
    if not torch.isfinite(torch.tensor(scores)).all():
        raise RuntimeError("invalid warmup")
    return scorer
