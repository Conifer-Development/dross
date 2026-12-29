// Loads the same WebAssembly that ships in the extension, for the scripts in this folder.
import { readFile } from "node:fs/promises";
import { combine } from "../extension/src/model.ts";
import { Network } from "../extension/src/network.ts";

const VERDICTS = ["fine", "borderline", "strong"];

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
  const engine = {
    score(text, { context = 0, off = 0, level = 1 } = {}) {
      const r = withText(text, (at, n) => e.dross_score(at, n, context, off, level)) >>> 0;
      return { score: r & 0xff, verdict: (r >>> 8) & 3, signals: r >>> 10 };
    },
    fingerprint: (text) => BigInt.asUintN(64, withText(text, (at, n) => e.dross_fingerprint(at, n))),
    distance: (a, b) => e.dross_distance(a, b),
    /** What the extension decides: the signals and the learned model together. Call `loadModel` first. */
    judge(text, { context = 0, level = 1 } = {}) {
      const { verdict, signals } = engine.score(text, { context, level });
      const learned = engine.network.read(text)?.score;
      return { rules: VERDICTS[verdict], verdict: combine(VERDICTS[verdict], learned, level, context, signals), signals, learned };
    },
    async loadModel(path = new URL("../extension/model.bin", import.meta.url)) {
      const file = await readFile(path);
      engine.network = new Network(e, file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
      return engine;
    },
  };
  return engine;
}

export const SIGNALS = [
  "stock phrases", "hook", "contrast template", "one-line paragraphs", "list format", "chatbot leftovers",
  "decorative letters", "empty praise", "engagement bait", "hashtag wall", "mention wall", "money bait",
  "hidden characters", "follow trading", "copied text", "repeat author", "promotion", "hype", "repeats the post", "question bait", "reply farm", "milestone",
];
