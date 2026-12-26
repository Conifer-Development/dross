const T = document.querySelector("[data-testid=tweetText]").textContent;
const put = (k, v) => document.documentElement.setAttribute("data-" + k, v);
(async () => {
  try {
    const f = await loadScorer(wasmBytes());
    const t = performance.now(); for (let i = 0; i < 2000; i++) f(T);
    put("content", "score=" + f(T) + " us/post=" + ((performance.now() - t) / 2).toFixed(1));
  } catch (e) { put("content", "FAIL " + e); }
  try { put("bg", JSON.stringify(await chrome.runtime.sendMessage({ text: T }))); } catch (e) { put("bg", "FAIL " + e); }
  put("done", "1");
})();
