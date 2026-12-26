if (typeof importScripts === "function") importScripts("score.js");
const ready = loadScorer(wasmBytes());
chrome.runtime.onMessage.addListener((m, _s, reply) => {
  ready.then((f) => reply({ ok: f(m.text) }), (e) => reply({ err: String(e) }));
  return true;
});
