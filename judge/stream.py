"""Experimental, standard safetensors checkpoints only. Merge one layer at a time."""

import json
from pathlib import Path

import torch
from accelerate import init_empty_weights
from bitsandbytes.nn import Linear4bit, Params4bit
from huggingface_hub import hf_hub_download
from safetensors import safe_open
from safetensors.torch import load_file
from transformers import AutoConfig, AutoModel


def stream_nf4(base, adapter, device):
    def locate(name):
        return str(Path(base) / name) if Path(base).is_dir() else hf_hub_download(base, name)

    index = json.loads(Path(locate("model.safetensors.index.json")).read_text())["weight_map"]
    cfg = AutoConfig.from_pretrained(base).text_config
    with init_empty_weights():
        net = AutoModel.from_config(cfg, dtype=torch.bfloat16, attn_implementation="sdpa")
    params = {k: tuple(v.shape) for k, v in net.named_parameters()}
    pcfg = json.loads((Path(adapter) / "adapter_config.json").read_text())
    if (
        pcfg["bias"] != "none"
        or pcfg.get("use_dora")
        or pcfg.get("use_rslora")
        or pcfg.get("rank_pattern")
        or pcfg.get("alpha_pattern")
    ):
        raise ValueError("plain LoRA required")
    fac = load_file(str(Path(adapter) / "adapter_model.safetensors"))
    factor = pcfg["lora_alpha"] / pcfg["r"]
    prefix = "model.language_model."
    selected = {k: v for k, v in index.items() if k.startswith(prefix)}
    if not selected:
        raise ValueError("unexpected checkpoint layout")
    for shard in sorted(set(selected.values())):
        with safe_open(locate(shard), framework="pt", device="cpu") as f:
            for name in f.keys():
                if name not in selected:
                    continue
                k = name.removeprefix(prefix)
                if k not in params:
                    raise ValueError("unknown tensor: " + k)
                layer, attr = k.rsplit(".", 1)
                m = net.get_submodule(layer)
                w = f.get_tensor(name).to(device=device, dtype=torch.bfloat16)
                if params.pop(k) != tuple(w.shape):
                    raise ValueError("shape mismatch")
                key = "base_model.model." + layer + ".lora_"
                if attr == "weight" and key + "A.weight" in fac:
                    a, b = [fac.pop(key + ch + ".weight").to(device).float() for ch in "AB"]
                    w = (w.float() + (b @ a) * factor).bfloat16()
                if (
                    attr == "weight"
                    and type(m) is torch.nn.Linear
                    and min(w.shape) >= 512
                    and m.in_features % 64 == 0
                ):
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
                        w,
                        requires_grad=False,
                        quant_type="nf4",
                        blocksize=64,
                        compress_statistics=False,
                        module=dst,
                    ).to(device)
                    dst.bias = m.bias
                    net.set_submodule(layer, dst)
                else:
                    setattr(m, attr, torch.nn.Parameter(w, requires_grad=False))
                del w
    if params or fac:
        raise ValueError(f"{len(params)} unmatched weights and {len(fac)} adapter tensors")
    net.config.use_cache = False
    return net.to(device).eval()
