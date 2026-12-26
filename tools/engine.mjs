// Loads the same WebAssembly that ships in the extension, for the scripts in this folder.
import { readFile } from "node:fs/promises";

export async function loadEngine(path = new URL("../build/dross.wasm", import.meta.url)) {
  const { instance } = await WebAssembly.instantiate(await readFile(path), {});
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  const withText = (text, run) => {
    const bytes = new TextEncoder().encode(text);
    const size = bytes.length || 1;
    const at = e.blood_alloc(size, 16) >>> 0;
    if (at === 0) throw new Error("out of memory");
    new Uint8Array(e.memory.buffer, at, bytes.length).set(bytes);
    try {
      return run(at, bytes.length);
    } finally {
      e.blood_free(at, size);
    }
  };
  return {
    score(text, { context = 0, off = 0, level = 1 } = {}) {
      const r = withText(text, (at, n) => e.dross_score(at, n, context, off, level)) >>> 0;
      return { score: r & 0xff, verdict: (r >>> 8) & 3, signals: r >>> 16 };
    },
    fingerprint: (text) => BigInt.asUintN(64, withText(text, (at, n) => e.dross_fingerprint(at, n))),
    distance: (a, b) => e.dross_distance(a, b),
  };
}

export const SIGNALS = [
  "stock phrases", "hook", "contrast template", "one-line paragraphs", "emoji list", "chatbot leftovers",
  "decorative letters", "empty praise", "engagement bait", "hashtag wall", "mention wall", "money bait",
  "hidden characters", "follow trading", "copied text", "repeat author",
];
