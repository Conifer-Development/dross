# Serving benchmarks

[New: 0, 3 and 5 earlier posts and a 3% second pass](#history-length-and-selective-rescoring-h100)

## Text-only experiments

One GPU per test. H200 ($5.20/hour) except where marked H100 ($4.60/hour) or A10 ($1.60/hour). Entries are **measured ASGI replay**, not browser/network delay. No port was opened. Wall time from request due to final JSON result; contains parse, queue, 4 ms batch window, tokenize, infer and copy. Cost per thousand = hourly rate / (3.6 × completed posts/s). At low load you pay for idle time. Excludes startup, network, CPU outside the quoted rental, storage, high availability. Use operational headroom; one short run per cell except the noted repeat, not a latency SLA.

* Q = Qwen3.8 27B and G = Gemma 4 31B base, lab seed-0 LoRA and linear heads. QG = both resident sequentially on **one** card, raw logits averaged before sigmoid. No averaging of different architectures' weights. For comparability H200 singles timed with the other engine resident but idle. Warm start. No text cache; hits explicitly marked below are score-cache hits only.
* 4,096 distinct nonblank texts randomly ordered from the cleaned train6 (not a representative real feed), seed 51; sampled prefixes identical across modes. Mean 83 tokens including wrapper; median 65; p90 165–166. No text printed, logged or copied to results. Each request has four texts. Max 420 tokens/post, batch 128, up to 8,192 padded tokens/forward in eager PyTorch; vLLM 0.36.0 eager offline LAST pooling with unnormalized FP32 head input, 8,192 token scheduler budget. Cache disabled in cold trials; higher benchmark timeouts and rate limits so overload is visible rather than rejected. Plain torch 2.16; vLLM torch 2.14. BF16 after LoRA merge; FP8 per-channel via vLLM; NF4 bitsandbytes 64-weight blocks on large linear layers, BF16 math. Misses include fresh tokenization; offline sorted throughput in logs is **not** interactive speed.
* **Paced:** one page every four seconds per reader, uniformly staggered, five pages per reader. Delay includes accumulated backlog from the scheduled time. Rate uses at least the 20s offered window, plus any drain beyond it. Delay in overloaded cells grows with test duration; it is **not** a steady-state estimate. At one reader p95 has only five samples. **Burst:** continuous closed loop, 1 outstanding request per reader, 48/16/5 pages apiece at 1/10/100 readers. Higher latency partly reflects intentional extra load. Cold trials use relaxed quota limits; cache checks use the service defaults. In 50hit exactly two of four texts per page are pre-cached; 100hit replays the same pages. Hit scenarios are synthetic, not a claim about real duplicate rates. 
* Source: lab jobs bf-2, vll-3, vfp-1, nf-1, card-1, double-1, single-1, small-1 and release-1. All serious scores are id-keyed raw logits, not HTTP probabilities.
* A10 exception: streamed NF4, 3,072-token forward budget, three paced pages per reader (12s window); 12/6/2 burst pages per reader. No SLA implication for overload: p95 at 100 readers includes posts that would have timed out or been rejected in a real installation. Delays count waiting from scheduled arrival even if the previous page was still pending. One H100 repeat uses the same feed for 50% hits then a second, disjoint slice for cold-cache requests with production limits. No duplicate throttling assumed.
* Jobs vfp-1, card-1, double-1 produced complete timing lines before crashing in interpreter teardown; vfp-1 predictions were verified by separate id-joined evaluation. The service explicitly closes renderers and engine cores now. Both single-1 and release-1 exited cleanly. The repeat includes first-use shape warmup after priming the cache, unlike the first trial which followed the cold-cache suite. H100-G denotes Gemma BF16. H100 FP8 tags use the same per-channel method as H200. For rate-limited use, size to the paced delay, not burst throughput or an all-hit synthetic upper bound.

## Quality guard

Cases in order Q / G / QG. Validation = unweighted ROC AUC with `s >= .5`, joined to the current 2,764 IDs. Standalone BF16 reference errors from rep: .0046 / .0043 / .0039. The more sensitive check is a paired author bootstrap (1,500 draws; 2,466 authors, seed 815, same draws for each variant).

|Comparison|AUC difference ± paired SE|Verdict|
|---|---|---|
|vLLM BF16 vs lab controls|+.00005±.00009 / −.00000±.00009 / +.00005±.00006|no detected loss|
|vLLM FP8 vs vLLM BF16|+.00003±.00036 / −.00038±.00039 / −.00008±.00028|all within one paired SE|
|PyTorch NF4 vs PyTorch BF16|−.00089±.00089 / −.00288±.00080 / −.00189±.00063|below standalone error but reject G and pair on paired loss|

A10 streamed NF4 Qwen: .9310±.0047; paired difference vs unquantized lab control −.00065±.00089. Peak allocation 16.23 GiB (not including driver overhead). The FP8 pair beat FP8 Gemma by .00551 (95% paired interval .00189–.00917). Do not use any of these copies as extra independent voters. No changes were picked on dev5 or tune4. Numerical changes in scores can still move a fixed cutoff. Remeasure after changing the checkpoint, training recipe, kernel or feed.

### Paced — requests with four posts

|tag|people|posts/s|p50 ms|p95 ms|$/1k|
|:--|--:|--:|--:|--:|--:|
|serve_q_ptbf16|1|1.00|118.5|119.9|1.44444|
|serve_q_ptbf16|10|10.00|117.5|135.0|0.14444|
|serve_q_ptbf16|100|59.24|9123.2|13043.1|0.02438|
|serve_g_ptbf16|1|1.00|83.5|142.7|1.44444|
|serve_g_ptbf16|10|10.00|92.9|193.3|0.14444|
|serve_g_ptbf16|100|57.59|9077.8|14849.5|0.02508|
|serve_qg_ptbf16|1|1.00|200.5|263.5|1.44444|
|serve_qg_ptbf16|10|10.00|202.6|322.1|0.14444|
|serve_qg_ptbf16|100|32.68|23614.2|41359.1|0.04420|
|serve_q_vllmbf16|1|1.00|111.3|116.0|1.44444|
|serve_q_vllmbf16|10|10.00|110.4|115.3|0.14444|
|serve_q_vllmbf16|100|98.68|314.4|456.5|0.01464|
|serve_g_vllmbf16|1|1.00|94.1|104.2|1.44444|
|serve_g_vllmbf16|10|10.00|93.9|101.7|0.14444|
|serve_g_vllmbf16|100|97.65|650.1|910.4|0.01479|
|serve_qg_vllmbf16|1|1.00|198.4|199.5|1.44444|
|serve_qg_vllmbf16|10|10.00|196.3|207.2|0.14444|
|serve_qg_vllmbf16|100|54.95|9642.4|16563.3|0.02629|
|serve_q_vllmfp8|1|1.00|144.3|146.5|1.44444|
|serve_q_vllmfp8|10|10.00|137.8|146.2|0.14444|
|serve_q_vllmfp8|100|99.11|246.9|330.9|0.01457|
|serve_g_vllmfp8|1|1.00|120.1|126.4|1.44444|
|serve_g_vllmfp8|10|10.00|117.5|122.9|0.14444|
|serve_g_vllmfp8|100|98.83|256.4|352.8|0.01462|
|serve_qg_vllmfp8|1|1.00|254.6|263.0|1.44444|
|serve_qg_vllmfp8|10|10.00|243.8|261.0|0.14444|
|serve_qg_vllmfp8|100|76.14|4416.8|6736.4|0.01897|
|serve_q_ptnf4|1|1.00|161.1|162.9|1.44444|
|serve_q_ptnf4|10|10.00|158.6|168.5|0.14444|
|serve_q_ptnf4|100|71.17|5962.6|8450.5|0.02030|
|serve_g_ptnf4|1|1.00|115.9|174.5|1.44444|
|serve_g_ptnf4|10|10.00|120.2|225.8|0.14444|
|serve_g_ptnf4|100|53.69|10390.6|17370.4|0.02690|
|serve_qg_ptnf4|1|1.00|274.6|329.2|1.44444|
|serve_qg_ptnf4|10|9.98|275.9|385.9|0.14469|
|serve_qg_ptnf4|100|29.42|26694.5|47058.4|0.04910|
|H100-G|1|1.00|94.8|99.3|1.27778|
|H100-G|10|10.00|91.4|102.8|0.12778|
|H100-G|100|98.14|586.6|837.4|0.01302|
|H100-G-50hit|100|99.32|122.4|175.7|0.01287|
|H100-QG-FP8|1|1.00|315.5|319.0|1.27778|
|H100-QG-FP8|10|10.00|312.9|319.1|0.12778|
|H100-QG-FP8|100|68.53|5898.1|9466.7|0.01865|
|H100-QG-FP8-50hit|100|97.73|672.2|905.2|0.01307|
|H100-G-FP8|1|1.00|162.7|165.0|1.27778|
|H100-G-FP8|10|10.00|160.8|167.6|0.12778|
|H100-G-FP8|100|98.57|415.7|580.6|0.01296|
|H100-G-FP8-50hit|100|98.83|246.6|318.5|0.01293|
|A10-Q-NF4|1|1.00|865.8|1008.6|0.44444|
|A10-Q-NF4|10|7.19|4318.5|7718.4|0.06185|
|A10-Q-NF4|100|9.18|71959.6|119249.6|0.04842|
|H100-QG-FP8-50repeat|100|97.39|642.3|2253.9|0.01312|
|H100-QG-FP8-repeat|100|70.48|5316.4|8858.2|0.01813|

### Burst — requests with four posts

|tag|people|posts/s|p50 ms|p95 ms|$/1k|
|:--|--:|--:|--:|--:|--:|
|serve_q_ptbf16|1|21.10|172.0|193.9|0.06846|
|serve_q_ptbf16|10|27.00|1208.4|3118.2|0.05351|
|serve_q_ptbf16|100|43.41|9133.4|11817.9|0.03327|
|serve_g_ptbf16|1|27.50|130.7|211.8|0.05253|
|serve_g_ptbf16|10|42.82|916.0|1067.1|0.03373|
|serve_g_ptbf16|100|57.79|6568.2|8757.5|0.02500|
|serve_qg_ptbf16|1|13.32|289.1|375.3|0.10845|
|serve_qg_ptbf16|10|23.14|1705.2|1938.3|0.06241|
|serve_qg_ptbf16|100|33.05|11480.3|15252.4|0.04371|
|serve_q_vllmbf16|1|34.69|108.7|126.1|0.04163|
|serve_q_vllmbf16|10|110.57|369.9|418.6|0.01306|
|serve_q_vllmbf16|100|121.16|3167.1|4197.3|0.01192|
|serve_g_vllmbf16|1|43.11|94.0|109.8|0.03350|
|serve_g_vllmbf16|10|97.34|418.0|489.8|0.01484|
|serve_g_vllmbf16|100|102.53|3754.1|4985.0|0.01409|
|serve_qg_vllmbf16|1|20.88|202.1|211.5|0.06917|
|serve_qg_vllmbf16|10|51.83|773.9|913.7|0.02787|
|serve_qg_vllmbf16|100|55.38|6856.1|9145.6|0.02608|
|serve_q_vllmfp8|1|27.12|131.2|141.5|0.05327|
|serve_q_vllmfp8|10|139.94|289.2|310.4|0.01032|
|serve_q_vllmfp8|100|160.00|2364.7|3167.3|0.00903|
|serve_g_vllmfp8|1|35.96|113.9|118.3|0.04017|
|serve_g_vllmfp8|10|128.50|312.6|348.8|0.01124|
|serve_g_vllmfp8|100|145.48|2624.2|3480.6|0.00993|
|serve_qg_vllmfp8|1|16.93|241.0|246.5|0.08533|
|serve_qg_vllmfp8|10|67.98|591.5|656.1|0.02125|
|serve_qg_vllmfp8|100|77.81|4914.8|6533.8|0.01856|
|serve_q_ptnf4|1|17.77|207.5|224.7|0.08126|
|serve_q_ptnf4|10|24.76|1350.4|3226.6|0.05833|
|serve_q_ptnf4|100|41.44|9598.9|12309.4|0.03485|
|serve_g_ptnf4|1|21.13|179.3|249.0|0.06836|
|serve_g_ptnf4|10|35.46|1038.9|2210.3|0.04074|
|serve_g_ptnf4|100|52.93|7190.2|9537.5|0.02729|
|serve_qg_ptnf4|1|10.52|374.7|453.7|0.13737|
|serve_qg_ptnf4|10|19.89|1990.0|2241.2|0.07262|
|serve_qg_ptnf4|100|30.31|12495.5|16630.5|0.04766|
|H100-G|1|44.27|91.6|105.7|0.02886|
|H100-G|10|96.32|427.9|491.8|0.01327|
|H100-G|100|104.41|3649.7|4856.0|0.01224|
|H100-G-100hit|100|62613.48|0.1|0.1|0.00002|
|H100-QG-FP8|1|12.68|312.0|323.4|0.10076|
|H100-QG-FP8|10|54.21|750.2|833.9|0.02357|
|H100-QG-FP8|100|69.53|5539.8|7332.4|0.01838|
|H100-QG-FP8-100hit|100|47346.33|0.1|0.1|0.00003|
|H100-G-FP8|1|26.25|161.5|165.7|0.04867|
|H100-G-FP8|10|108.37|367.4|435.9|0.01179|
|H100-G-FP8|100|132.22|2866.7|3800.9|0.00966|
|H100-G-FP8-100hit|100|50408.43|0.1|0.1|0.00003|
|A10-Q-NF4|1|6.05|583.6|1130.9|0.07347|
|A10-Q-NF4|10|6.57|6140.6|7148.0|0.06766|
|A10-Q-NF4|100|8.91|43551.2|57365.5|0.04987|


## History length and selective rescoring (H100)

These are input-cost tests of the existing merged Gemma-4-31B **text** checkpoint with new prompts. They do **not** evaluate the accuracy of context, a context-finetuned model, a gate, or the choice of a threshold. We timed one dedicated H100 ($4.60/h), vLLM LAST, same token and scheduling code as the service, CLEAN=1, score cache off. No context fetch, network, startup, or second checkpoint residency/swap cost is included. Real earlier posts must already be on hand.

* Fresh context-team train6 join, IDs intersected with current train6 after blocking, all available account keys screened, 5 prior status IDs strictly smaller than target, most recent first. Distinct nonblank eligible targets, shuffled with seed 51; the same 2,000 targets and prefix of each history in each precision. No metadata added beyond history. This selects general-feed accounts with enough history, not average production traffic; even the zero-history numbers are not directly comparable to the main tables.
* Four posts per request. Paced: 10 or 100 readers with staggered starts every 4s for 5 pages each (200 or 2,000 posts total). Delays start from the scheduled time, so include any accumulated backlog. Actual rate includes draining the last page, minimum window 20 s. Burst: one outstanding page per reader in a closed loop for 15/3 pages each at 10/100 readers (600/1,200 posts). Higher quotas and relaxed timeout to measure overload instead of 503s. All latencies in ms; few samples at low concurrency. Single trials, not SLAs. Cost per 1,000 **target posts** includes idle and redo time, not earlier posts in the denominator.
* Plain numbers mean use 0/3/5 earlier posts for every target. **+3/+5** mean plain first for all, then re-request only a fixed 3% of posts with that many earlier posts, holding the page until its selected posts return. Uniform sample without replacement, seed 907, not an actual uncertainty rule. Six of 200 or 60 of 2,000 posts in the paced trials. "Affected" means pages containing at least one such post. Except for 2×FP8, both passes share the same engine and queue; this models one checkpoint trained to accept both input types. A dedicated second card would cost extra even when idle. At 100 posts/s an extra always-on H100 alone costs $0.0128/1k.
* Tokens at 0/3/5: mean 103/263/364, median 75/245/351, p95 283/473/606. The proxy uses the provisional history prompt (256 code points per prior, up to 604 prefix tokens). Apply results to comparable input lengths only. Quotas were raised and the timeout was 240 seconds so overload could be observed. Latency above the 20-second test window is backlog, not steady state. Page p95 is end-to-end including the selected redo. Affected-page p95 uses 57 pages with at least one of the 60 redos at 100 readers.
* **2×FP8** tests two separate engine copies on the same H100, independent queues and different prompt modes, each given 47% of GPU memory. Both load the same base Gemma adapter as a stand-in for two same-size judges, not the Qwen/Gemma ensemble. Not two GPU bills. BF16 would require separate hardware for two such resident copies.
* Aggregate sources `ctx_fp8-1`, `ctx_bf16-1`, `dual-1` under ../jobs and ../out. No validation reads or decisions about ranking based on these timings.

### Paced history results

|precision|earlier|10 readers: posts/s|10 p95 ms|10 $/1k|100 readers: posts/s|100 p95 ms|100 $/1k|100 affected p95 ms|
|---|---|---:|---:|---:|---:|---:|---:|---:|
|bf16|0|10.00|132|0.12778|84.50|4,219|0.01512|—|
|bf16|3|10.00|171|0.12778|36.04|35,118|0.03545|—|
|bf16|5|10.00|201|0.12778|26.20|56,546|0.04878|—|
|bf16|+3|10.00|134|0.12778|78.92|7,234|0.01619|8,117|
|bf16|+5|10.00|139|0.12778|77.00|7,756|0.01659|10,252|
|fp8|0|10.00|120|0.12778|98.47|587|0.01298|—|
|fp8|3|10.00|149|0.12778|41.70|28,102|0.03064|—|
|fp8|5|10.00|177|0.12778|37.17|33,824|0.03438|—|
|fp8|+3|10.00|178|0.12778|97.90|999|0.01305|1,282|
|fp8|+5|10.00|165|0.12778|97.68|1,010|0.01308|1,310|
|2xfp8|0|10.00|169|0.12778|96.84|1,108|0.01319|—|
|2xfp8|+3|10.00|250|0.12778|95.01|1,656|0.01345|1,764|
|2xfp8|+5|10.00|251|0.12778|93.39|2,142|0.01368|2,180|

### Burst history results

|precision|earlier|10 readers: posts/s|10 p95 ms|10 $/1k|100 readers: posts/s|100 p95 ms|100 $/1k|100 affected p95 ms|
|---|---|---:|---:|---:|---:|---:|---:|---:|
|bf16|0|80.08|555|0.01596|83.87|6,101|0.01523|—|
|bf16|3|35.43|1,210|0.03606|31.07|19,553|0.04112|—|
|bf16|5|26.47|1,606|0.04828|26.64|19,086|0.04797|—|
|bf16|+3|74.51|915|0.01715|79.42|7,822|0.01609|9,300|
|bf16|+5|71.24|955|0.01794|77.79|7,975|0.01643|9,519|
|fp8|0|107.42|428|0.01189|117.84|4,294|0.01084|—|
|fp8|3|50.71|849|0.02520|51.52|9,914|0.02480|—|
|fp8|5|37.22|1,160|0.03433|37.98|13,335|0.03364|—|
|fp8|+3|94.55|711|0.01351|110.73|5,656|0.01154|6,702|
|fp8|+5|92.69|745|0.01379|108.98|5,707|0.01172|6,809|
|2xfp8|0|87.74|485|0.01456|104.56|4,891|0.01222|—|
|2xfp8|+3|80.38|653|0.01590|99.58|4,951|0.01283|4,448|
|2xfp8|+5|78.90|692|0.01619|96.85|5,090|0.01319|4,589|

