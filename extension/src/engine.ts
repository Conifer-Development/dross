// Calls the scoring engine. The numbers here match `engine/src/score.blood`.
import wasm from "../../build/dross.wasm";
import { BALANCED, combine, type Verdict } from "./model";
import type { NetworkExports } from "./network.ts";

/** What people see for each signal, in bit order. */
export const SIGNALS = [
  "Stock phrases",
  "Hook opener",
  "“Not X, it’s Y”",
  "One line per sentence",
  "List format",
  "Chatbot leftovers",
  "Decorative letters",
  "Empty praise",
  "Engagement bait",
  "Hashtag wall",
  "Mention wall",
  "Money bait",
  "Hidden characters",
  "Follow trading",
  "Copied text",
  "Repeat author",
  "Promotion",
  "Hype",
  "Repeats the post",
  "Question bait",
  "Far more replies than usual",
  "Milestone post",
] as const;

/** Signals about what a post is for. The others are about how it is written. */
const SPAM = new Set<string>([
  "Engagement bait", "Hashtag wall", "Mention wall", "Money bait", "Hidden characters", "Follow trading", "Copied text",
  "Repeat author", "Promotion", "Question bait", "Far more replies than usual", "Milestone post",
]);

export const CONTEXT = { reply: 1, copied: 2, repeatAuthor: 4, echo: 8, replyHeavy: 16 } as const;

/** What people see when the learned model marks a post that the signals alone would not. */
export const LEARNED = "Overall pattern";
/** What people see when it was their own marks that made the difference. */
export const TAUGHT = "Like posts you marked";

export interface Result {
  verdict: Verdict;
  /** "slop" or "spam". */
  kind: string;
  reasons: string[];
}

interface Exports extends NetworkExports {
  __wasm_call_ctors?(): void;
  dross_score(at: number, size: number, context: number, off: number, level: number): number;
  dross_echoes(reply: number, replySize: number, post: number, postSize: number): number;
  dross_fingerprint(at: number, size: number): bigint;
  dross_distance(a: bigint, b: bigint): number;
}

/** Fingerprints this close are copies. Measured with `tools/copies.mjs`; see docs/MEASUREMENTS.md. */
const COPY_DISTANCE = 8;
const VERDICTS: Verdict[] = ["fine", "borderline", "strong"];
const rank = (verdict: Verdict) => VERDICTS.indexOf(verdict);

/** Starts the engine. */
export async function start(): Promise<Exports> {
  const { instance } = await WebAssembly.instantiate(wasm, {});
  const exports = instance.exports as unknown as Exports;
  exports.__wasm_call_ctors?.();
  return exports;
}

export class Engine {
  private constructor(private readonly wasm: Exports) {}

  static async load(): Promise<Engine> {
    return new Engine(await start());
  }

  /** `learned` is what the model makes of the post, or missing when it couldn't run. `lean` is what the person's marks add. */
  score(text: string, context: number, learned: number | undefined, lean: number): Result {
    const r = this.withText(text, (at, size) => this.wasm.dross_score(at, size, context, 0, BALANCED)) >>> 0;
    const rules = VERDICTS[(r >>> 8) & 3] ?? "fine";
    const signals = r >>> 10;
    const alone = combine(rules, learned, BALANCED, context, signals);
    const verdict = combine(rules, learned, BALANCED, context, signals, lean);
    const reasons: string[] = SIGNALS.filter((_, bit) => (signals >> bit) & 1);
    // Naming only a weak signal would hide what decided it.
    if (rank(verdict) > rank(alone)) reasons.push(TAUGHT);
    else if (rank(verdict) > rank(rules)) reasons.push(LEARNED);
    return { verdict, kind: reasons.every((reason) => SPAM.has(reason)) ? "spam" : "slop", reasons };
  }

  /** Whether a reply mostly says the post again. */
  echoes(reply: string, post: string): boolean {
    return this.withText(reply, (a, n) => this.withText(post, (b, m) => this.wasm.dross_echoes(a, n, b, m))) === 1;
  }

  /** 0 when the text is too short to compare. */
  fingerprint(text: string): bigint {
    return BigInt.asUintN(64, this.withText(text, (at, size) => this.wasm.dross_fingerprint(at, size)));
  }

  isCopy(a: bigint, b: bigint): boolean {
    return a !== 0n && b !== 0n && this.wasm.dross_distance(a, b) <= COPY_DISTANCE;
  }

  private withText<T>(text: string, run: (at: number, size: number) => T): T {
    const bytes = new TextEncoder().encode(text);
    const room = bytes.length || 1;
    const at = this.reserve(room);
    new Uint8Array(this.wasm.memory.buffer, at, bytes.length).set(bytes);
    try {
      return run(at, bytes.length);
    } finally {
      this.wasm.blood_free(at, room);
    }
  }

  private reserve(size: number): number {
    const at = this.wasm.blood_alloc(size, 16) >>> 0;
    if (at === 0) throw new Error("Dross: the engine is out of memory");
    return at;
  }
}
