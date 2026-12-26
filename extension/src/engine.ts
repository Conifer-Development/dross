// Calls the scoring engine. The numbers here match `engine/src/score.blood`.
import wasm from "../../build/dross.wasm";

/** What people see for each signal, in bit order. */
export const SIGNALS = [
  "Stock phrases",
  "Hook opener",
  "“Not X, it’s Y”",
  "One line per sentence",
  "Emoji list",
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
] as const;

export const CONTEXT = { reply: 1, copied: 2, repeatAuthor: 4 } as const;

export type Verdict = "fine" | "borderline" | "strong";
export interface Result {
  score: number;
  verdict: Verdict;
  reasons: string[];
}

interface Exports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?(): void;
  blood_alloc(size: number, align: number): number;
  blood_free(at: number, size: number): void;
  dross_score(at: number, size: number, context: number, off: number, level: number): number;
  dross_fingerprint(at: number, size: number): bigint;
  dross_distance(a: bigint, b: bigint): number;
}

/** Fingerprints this close are copies. Measured with `tools/copies.mjs`; see docs/MEASUREMENTS.md. */
const COPY_DISTANCE = 8;
const VERDICTS: Verdict[] = ["fine", "borderline", "strong"];

export class Engine {
  private constructor(private readonly wasm: Exports) {}

  static async load(): Promise<Engine> {
    const { instance } = await WebAssembly.instantiate(wasm, {});
    const exports = instance.exports as unknown as Exports;
    exports.__wasm_call_ctors?.();
    return new Engine(exports);
  }

  score(text: string, context: number, level: number): Result {
    const r = this.withText(text, (at, size) => this.wasm.dross_score(at, size, context, 0, level)) >>> 0;
    const signals = r >>> 16;
    return {
      score: r & 0xff,
      verdict: VERDICTS[(r >>> 8) & 3] ?? "fine",
      reasons: SIGNALS.filter((_, bit) => (signals >> bit) & 1),
    };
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
    const at = this.wasm.blood_alloc(room, 16) >>> 0;
    if (at === 0) throw new Error("Dross: the engine is out of memory");
    new Uint8Array(this.wasm.memory.buffer, at, bytes.length).set(bytes);
    try {
      return run(at, bytes.length);
    } finally {
      this.wasm.blood_free(at, room);
    }
  }
}
