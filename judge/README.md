# The judge

Two large models that take a second look at posts the small model in the browser is unsure of. The extension asks this server only if
the person turned that on and entered its address. Every request and answer is described below.

**The weights are on Hugging Face as [charlesv11/dross](https://huggingface.co/charlesv11/dross/tree/main/large), in `large/`.** **It is switched
off for now:** the Dross people install has no second look, and [the trial](#a-small-hosted-trial) isn't running. On posts neither had seen, a second look cut fine posts
marked from 6.4% to 1.9% and removed 75% of the slop instead of 57%. See [the measurements](../docs/MEASUREMENTS.md).

## The two models and their settings

| | Base | Reads | `center` | `scale` |
|---|---|---|---|---|
| Gemma | `google/gemma-4-31B`, commit `5bbc2fb1c1b2` | `context` | -0.6875 | 1.8736 |
| Qwen | `Qwen/Qwen3.8-27B`, commit `37561816e66b` | `text` | -0.8438 | 1.9926 |

```json
[{"adapter":"/weights/gemma","base":"/weights/gemma-base","reads":"context","center":-0.6875,"scale":1.8736},
 {"adapter":"/weights/qwen","base":"/weights/qwen-base","reads":"text","center":-0.8438,"scale":1.9926}]
```

Use this as `MODELS`. The cut-offs in `extension/src/model.ts` belong to exactly these weights and settings. They are 0.34, -0.12 and
-0.36 before the sigmoid, or 0.584, 0.470 and 0.411 in the answer. By our estimate 1, 3 and 5% of good posts score above them.
New weights need new cut-offs.

In full precision (BF16) the PyTorch path gave the scores used in training: on 500 posts the typical difference was 0.01, where
scores vary by about 1.9. The faster paths below were measured with earlier weights.

## HTTP contract

`POST /v1/score`, `Content-Type: application/json`. Send an array of 1–64 posts. Mix legacy strings and objects freely:

```json
[
  "My train was late.",
  {"text":"Found the reason for the delay.", "quoted":"Signal failure", "pictures":1,
   "earlier":["Still stuck here.", "At the station."]}
]
```

|Field|Type|Maximum|
|---|---|---|
|plain string or required `text`|nonblank string|8,192 bytes|
|`quoted`|text of the quoted post|4,096 bytes|
|`pictures`|number of pictures, no URLs or files|0–4|
|`earlier`|older posts by the **same author**, newest first|5 strings, 4,096 bytes each|

Leave out what is missing; don't send nulls. There is no field for a name, handle or address, and any other field fails the whole list (400), as do wrong types and malformed JSON. Too long a text or list gives 413. The uncompressed body is limited to 128 KiB. The server fetches nothing and can't check that earlier posts are older, by the same author or public: that is up to the caller.

* 200: `{"scores":[0.03,0.12]}` (illustrative). Same length and order, including duplicates. Each number in [0,1] is sigmoid of the mean model logit; **not** a calibrated probability or a decision. Larger = more likely to fold. Use your own validated threshold.
* `GET /health`: 200 `{"ready":true}` when the inference worker is ready, otherwise 503. Errors are generic, no inputs echoed. Bad request 400, too large 413, wrong media 415, client quota 429, busy/unavailable 503. For 429/503 back off with jitter; leave posts visible if uncertain.

## What the models read

[seen_format.py](seen_format.py) builds the prompt. All scores, settings and cut-offs here were measured with it, so don't change it for these weights. Qwen was trained with this file. Gemma was trained with a close relative that also named the account and whom a reply was to. It turns every @mention into `@someone`, takes out links to X, undoes lookalike and invisible letters, and cuts each part to its length. Raw or already cleaned text gives the same result.

Each model in `MODELS` says what it `reads`: `"text"` (the default) is the post alone, `"context"` adds the quote, picture count and earlier posts. A post without any of these gives the same prompt either way.

Scores from another model, precision or prompt need new cut-offs.

## Local operation

This is an inference service, **not** an X client. It doesn't fetch, store or return posts. Run a single process per replica and keep it on a trusted network. Use a recent NVIDIA driver supporting the installed PyTorch CUDA build (tested lab runtime: Python 3.12, torch 2.16 / CUDA 13.2), Linux x86-64, a BF16-capable card with room for weights, merge and activations. For BF16 plan for 80 GB per large model, H200 for both on one GPU. For FP8 both fit one 80 GB H100; for 24 GB see the streaming option below. Each can also have its own visible CUDA index. Two indices do not automatically overlap inference.

Get the trained adapters with `hf download charlesv11/dross --include "large/*" --local-dir weights`, which gives `weights/large/gemma` and `weights/large/qwen`.
The public base alone is not a judge. Each model needs:

* `adapter_config.json` and `adapter_model.safetensors` for the text backbone, plus `head.pt` (PyTorch state_dict of a single Linear(hidden_size, 1) with bias). Never use untrusted weights. Use matched tokenizer, base revision, head and adapter.
* The complete local base snapshot including tokenizer. With the Hugging Face CLI, e.g. `hf download Qwen/Qwen3.8-27B --local-dir weights/qbase`. Likewise `google/gemma-4-31B` for the Gemma base control. Pin the revision you trained on. Base model cards: [Qwen](https://huggingface.co/Qwen/Qwen3.8-27B), [Gemma](https://huggingface.co/google/gemma-4-31B). Files must be readable by the service user. Don't mount your whole home, credentials or datasets.

From this directory, with one model's files under `weights/q` and `weights/qbase`:

```sh
docker build -t dross-judge .
docker run --rm --gpus all -p 127.0.0.1:8080:8080 \
  --mount type=bind,src="$PWD/weights",dst=/weights,readonly \
  -e HF_HUB_OFFLINE=0 -e MODELS='[{"adapter":"/weights/q","base":"/weights/qbase"}]' dross-judge
```

On its first start transformers downloads four small helper packages from [kernels-community](https://huggingface.co/kernels-community)
(`activation`, `einops`, `fla` and `mamba-ssm`), which is why the image goes online here. Without them it can't load the models. To stay offline, start it
once online with `HF_HUB_CACHE` on a volume you keep, then set `HF_HUB_OFFLINE=1`.

Or without Docker, in an isolated Python 3.12 environment:

```sh
pip install -r requirements.txt
export MODELS='[{"adapter":"weights/q","base":"weights/qbase"}]'
python service.py
```

Wait for warmup. Set JUDGE_URL to the private base URL on **your own host**, then from that host:

```sh
curl -fsS "$JUDGE_URL/health"
curl -fsS "$JUDGE_URL/v1/score" -H 'Content-Type: application/json' --data '["My train was late.","What a day."]'
```

`MODELS` is a JSON list. To average, use e.g. `[{"adapter":"/weights/q","base":"/weights/qbase"},{"adapter":"/weights/g","base":"/weights/gbase","device":0}]`. Use `"device":1` for the second card. The PyTorch path merges LoRA at startup; no generation, KV cache or image input. The head sees the last **real** hidden state. Padding and numerical precision can slightly affect scores. Revalidate thresholds after any model, precision or kernel change.

## Limits and failure policy

* `BATCH=128` unique posts per dispatch, `WAIT_MS=4` fill time, `TOKENS=8192` padded tokens per torch forward. Length-sorted, bounded sub-batches. Reduce TOKENS (at least 1,364 for a model that reads context, 464 for text) for less activation memory. `PENDING=1024` unique misses including in-flight; overloaded requests fail as a whole. `DEADLINE=30` seconds for scoring, 5 s body timeout. A timed-out client doesn't abort shared work. Model errors latch unhealthy: restart after diagnosing the cause. Startup failure or hang can mean no HTTP response; supervise the process.
* Each direct peer IP gets a token bucket: `RATE=8` posts/s, `BURST=128` (including hits), minimum one per attempt; `CLIENTS=8192` active buckets. Proxy headers deliberately ignored. Uvicorn limits concurrency to 256. No access logs, no payloads in errors. Use a private ingress with TLS, auth, per-user limits, header/connection limits and body logging/tracing **off**. A proxy or shared NAT will otherwise share a bucket. The bare Python process binds all interfaces: firewall it. Do not expose directly on the Internet.
* Single-flight deduplication; process-local LRU `CACHE=50000`, `TTL=600` seconds (lazy expiry). Cache and concurrent work use the canonical JSON of the entire original item before cleaning or truncation. Object keys are sorted; types, missing fields, list order and even fields ignored by the selected model are distinct. Entries contain a keyed BLAKE2b digest (fresh random process secret), expiry and scalar only. Restart clears them. Raw requests exist transiently in memory and accelerator buffers; no claim of secure erasure. Disable core dumps and untrusted instrumentation. Shared hit timing may reveal repeated queries: use separate replicas per trust domain or set CACHE=0 (in-flight coalescing remains).
* Tests (no model, GPU, downloads of posts or web server needed): `python -m pip install pytest && python -m pytest -q`. Run the health and score probes above with your weights before use.

## Faster path: vLLM as a classifier

Use **one visible GPU** per service. The offline engine runs in the service, *not* on another HTTP port. It receives token IDs, not client strings. The `dross` loader streams the standard LoRA deltas into BF16 weights before packing/optional quantization, verifies every adapter layer matched, and avoids a second full checkpoint on disk. The LAST pooler must **not** normalize its output. The original FP32 linear head (including bias) scores each vector. No generation or prompt prefix caching. This path is pinned to vLLM 0.36.0 and assumes standard bias-free LoRA on the two named text backbones, ordinary safetensors base checkpoints, and one service process started via `python service.py` (registration must run in spawned workers).

Example on a dedicated 80 GB Hopper card with Gemma. Use the same weights layout as above, this time under `g` and `gbase`:

```sh
docker build --build-arg ENGINE=vllm -t dross-pool .
docker run --rm --gpus device=0 --shm-size=4g -p 127.0.0.1:8080:8080 \
  --mount type=bind,src="$PWD/weights",dst=/weights,readonly \
  -e MODELS='[{"adapter":"/weights/g","base":"/weights/gbase","memory":0.90,"precision":"bf16"}]' dross-pool
```

Outside Docker use a **separate** environment with `pip install -r requirements-vllm.txt`, then `ENGINE=vllm HF_HUB_OFFLINE=1 python service.py` with MODELS set. Allow minutes for startup and first-use kernel compilation. Give the container time to drain outstanding inference and shut down workers (e.g. Docker stop timeout 90s). Some early benchmark processes that relied on interpreter cleanup aborted on exit; the service explicitly shuts down engine cores at lifespan shutdown.

* For FP8 use `"precision":"fp8"` (vLLM online per-channel, BF16 input checkpoint). `memory` is the fraction of total GPU memory for that engine. Leave headroom and do not co-locate other applications. For a two-model H100 (80 GB) or H200 example use:
  ```json
  [{"adapter":"/weights/q","base":"/weights/qbase","memory":0.44,"precision":"fp8"},
   {"adapter":"/weights/g","base":"/weights/gbase","memory":0.50,"precision":"fp8"}]
  ```
* This vLLM path uses a fixed 8,192-token engine batch budget. TOKENS and device are for the plain PyTorch path only. For the latter, experimental NF4 requires `pip install bitsandbytes==0.51.0` in the torch environment and `"precision":"nf4"`. It reduces resident weight memory but **loads/merges at BF16 first**; it is not a low-VRAM loader. Do not mix torch and vLLM environments.
* See [the benchmarks](BENCHMARKS.md) for speed, cost and their limits. They used raw logits and an earlier pair.
* Optional synthetic checkpoint test: `docker run --rm --network none -v "$PWD/test_model.py:/app/check.py:ro" dross-judge python check.py` (substitute your torch image tag).

## 24 GB experimental path

For **Qwen3.8 27B only**, the `stream_nf4` option builds a meta-device text model, reads each safetensors shard, merges the trained LoRA into one weight at a time, quantizes large linear layers to NF4 and releases the temporary buffers. Requires the original sharded base with `model.safetensors.index.json`, not a prequantized download. The A10 timing probe peaked at 16.23 GiB of PyTorch allocations, excluding CUDA overhead. This is for light personal traffic: throughput was below 10 posts/s, and your cold start may include minutes of kernel compilation.

```sh
docker build --build-arg ENGINE=nf4 -t dross-small .
docker run --rm --gpus device=0 -p 127.0.0.1:8080:8080 \
  --mount type=bind,src="$PWD/weights",dst=/weights,readonly \
  -e HF_HUB_OFFLINE=0 -e TOKENS=3072 -e MODELS='[{"adapter":"/weights/q","base":"/weights/qbase","precision":"stream_nf4"}]' dross-small
```

## A small hosted trial

[trial.py](trial.py) puts the judge on [Modal](https://modal.com) for a few invited people. It runs the PyTorch path in full precision on one H200.

- **Each person has an address of their own**, `https://HOST/KEY`, to paste in the popup. [gate.py](gate.py) knows only the keys' SHA-256 and gives
  each person the limits above. Anyone else gets a 404 and never starts the graphics card.
- **The card is off until someone asks** and goes off again after five quiet minutes. Starting takes about four minutes. Until then the gate answers 503 and
  Dross keeps its own verdict. Once on, 1 to 16 posts take 0.8 to 2 seconds, 3.4 at worst in 36 tries. Dross waits 4.
- **It gives the measured scores.** On 300 validation posts sent through the public address, the typical difference from the lab was 0.003, and
  one post changed sides at one of the three cut-offs.
- **It can't run up a bill.** The gate stops asking after 4 hours a day or 20 hours in all, about $110. `python trial.py spent` shows the hours.
- **Nothing is saved.** Requests to Modal's servers pass straight through, and neither program logs a post.

`python trial.py` lists the commands.

## Optional standardized blend

The HTTP scores use raw logits by default, as benchmarked. To match another **validated** blend, each model spec can also set numeric `center` and positive `scale` (defaults 0 and 1). The averaged inputs then become `(logit-center)/scale`. If your decision threshold on the resulting mean is `t`, compare the response score to `1/(1+exp(-t))`, **not** to `t`. Re-estimate these settings when changing checkpoints.
