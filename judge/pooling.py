"""vLLM 0.36 offline classifier: merge before vLLM packs the projections.
Registration happens on import, including spawn. Never use a generation task.
"""

import copy
import json
import os
from pathlib import Path

import torch
from safetensors.torch import load_file

os.environ.update(
    VLLM_NO_USAGE_STATS="1",
    DO_NOT_TRACK="1",
    VLLM_LOGGING_LEVEL="CRITICAL",
    VLLM_WORKER_MULTIPROC_METHOD="spawn",
    VLLM_TRACE_FUNCTION="0",
)
from vllm import LLM
from vllm.config import PoolerConfig
from vllm.model_executor.model_loader import register_model_loader
from vllm.model_executor.model_loader.default_loader import DefaultModelLoader

from model import Inputs, base_name, head


@register_model_loader("dross")
class MergedLoader(DefaultModelLoader):
    def __init__(self, load_config):
        cfg = copy.deepcopy(load_config)
        self.path = Path(cfg.model_loader_extra_config.pop("adapter"))
        cfg.load_format = "safetensors"
        super().__init__(cfg)

    def get_all_weights(self, model_config, model):
        cfg = json.loads((self.path / "adapter_config.json").read_text())
        if not (
            cfg["bias"] == "none"
            and not cfg.get("use_dora")
            and not cfg.get("use_rslora")
            and not cfg.get("rank_pattern")
            and not cfg.get("alpha_pattern")
        ):
            raise ValueError("only standard LoRA is supported")
        scale = cfg["lora_alpha"] / cfg["r"]
        factors = load_file(str(self.path / "adapter_model.safetensors"))
        pending = {}
        for k, v in factors.items():
            name, factor = k.split(".lora_")
            key = "layers." + name.split(".layers.")[1] + ".weight"
            pending.setdefault(key, {})[factor] = v
        count = len(pending)
        for k, w in super().get_all_weights(model_config, model):
            if ".layers." in k and "vision" not in k and "visual" not in k:
                pair = pending.pop("layers." + k.split(".layers.")[1], None)
                if pair:
                    a, b = [pair[f + ".weight"].cuda().float() for f in "AB"]
                    w = (w.cuda().float() + (b @ a) * scale).bfloat16()
            yield k, w
        if not count or pending:
            raise ValueError(f"{len(pending)} unmatched of {count} layers")


class VScorer:
    def __init__(self, adapter, base=None, precision="bf16", memory=0.85, reads="text"):
        base = base or base_name(adapter)
        if precision not in ("bf16", "fp8"):
            raise ValueError("unsupported vLLM precision")
        self.inputs = Inputs(base, reads)
        self.proj = head(adapter)
        self.llm = LLM(
            model=base,
            runner="pooling",
            convert="embed",
            dtype="bfloat16",
            load_format="dross",
            model_loader_extra_config={"adapter": str(adapter)},
            pooler_config=PoolerConfig(seq_pooling_type="LAST", use_activation=False),
            language_model_only=True,
            skip_tokenizer_init=False,
            enable_prefix_caching=False,
            enforce_eager=True,
            max_num_seqs=128,
            max_model_len=max(512, self.inputs.max_length),
            max_num_batched_tokens=8192,
            gpu_memory_utilization=memory,
            disable_log_stats=True,
            quantization=None if precision == "bf16" else "fp8_per_channel",
        )
        self.first = True

    @torch.inference_mode()
    def __call__(self, texts):
        prompts = [{"prompt_token_ids": x} for x in self.inputs(texts)]
        ans = self.llm.embed(prompts, use_tqdm=False)
        hidden = torch.tensor([o.outputs.embedding for o in ans])
        if self.first:
            self.first = False
            if hidden.norm(dim=1).mean() <= 2:
                raise ValueError("pooler normalization must be disabled")
        return self.proj(hidden).flatten().tolist()

    def close(self):
        # Release background processes and sockets before CPython finalizes.
        engine = self.llm.llm_engine
        try:
            engine.renderer.shutdown()
        finally:
            engine.engine_core.shutdown(timeout=15)
