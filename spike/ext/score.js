async function loadScorer(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const e = instance.exports;
  if (e.__wasm_call_ctors) e.__wasm_call_ctors();
  return (text) => {
    const b = new TextEncoder().encode(text);
    const p = e.blood_alloc(b.length || 1, 16) >>> 0;
    new Uint8Array(e.memory.buffer, p, b.length).set(b);
    const r = e.dross_score(p, b.length);
    e.blood_free(p, b.length || 1);
    return r;
  };
}
const B64 = "__WASM__";
const wasmBytes = () => Uint8Array.from(atob(B64), (c) => c.charCodeAt(0));
