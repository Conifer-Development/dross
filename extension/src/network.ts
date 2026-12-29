// The learned model: loads its file and runs it in the engine. It takes tens of megabytes, so only the background page
// holds one, and tabs ask it. `tools/train/` makes the file.
import { Pieces } from "./pieces.ts";

export interface NetworkExports {
  memory: WebAssembly.Memory;
  blood_alloc(size: number, align: number): number;
  blood_free(at: number, size: number): void;
  dross_network(weights: number, count: number, floats: number, floatCount: number, pieces: number, size: number,
                kind: number, kindSize: number, layers: number, width: number, heads: number, first: number, end: number): number;
  dross_network_weights(layers: number, width: number): number;
  dross_network_floats(layers: number, width: number): number;
}

/** Weights are stored in groups of this many outputs, and in each group two inputs at a time, as `network.blood` reads them. */
const GROUP = 16;
const PAIR = 2;
/** A vector is kept as whole numbers, this many to 1. They end at `MOST`, so that each fits in a byte. */
export const STEPS = 100;
const MOST = 127;
/** Links, names and hashtags don't count. */
const FEWEST_WORDS = 3;

export interface Reading {
  /** Above 0 is more like slop than not. */
  score: number;
  /** What kind of post it is, as `width` whole numbers. Posts alike in kind have vectors alike. */
  vector: number[];
}

/**
 * The file: how many pieces, layers and places, and the length of the list of pieces; that list; the pieces' embeddings; the
 * places' embeddings; then the weights in the order `network.blood` gives. A matrix is one step size for each output, the
 * shifts, then one signed byte for each weight. Everything else is 32-bit floats.
 */
export class Network {
  private readonly wasm: NetworkExports;
  private readonly pieces: Pieces;
  private readonly width: number;
  private readonly heads: number;
  private readonly layers: number;
  private readonly steps: Float32Array;
  private readonly embeddings: Int8Array;
  private readonly places: Float32Array;
  private readonly weights: number;
  private readonly count: number;
  private readonly floats: number;
  private readonly floatCount: number;

  constructor(wasm: NetworkExports, file: ArrayBuffer) {
    this.wasm = wasm;
    let at = 0;
    const floats = (n: number) => new Float32Array(file, (at += n * 4) - n * 4, n);
    const bytes = (n: number) => {
      const from = at;
      at += Math.ceil(n / 4) * 4;
      return new Int8Array(file, from, n);
    };
    // A zero vocabulary size marks the extended format. Otherwise use the
    // original 384-wide model header verbatim.
    const header = new Uint32Array(file, 0, 3);
    const extended = header[0] === 0;
    const width = this.width = extended ? header[1]! : 384;
    const heads = this.heads = extended ? header[2]! : 12;
    const inner = 4 * width;
    if (extended) at += 12;
    const [known, layers, places, size] = new Uint32Array(file, (at += 16) - 16, 4) as unknown as [number, number, number, number];
    if (!width || width > 768 || width % GROUP || !heads || width % (4 * heads) || !layers || layers > 64 ||
        !known || places < 128) throw new Error("Dross: invalid model shape");
    this.pieces = new Pieces(new TextDecoder().decode(bytes(size)).split("\n"));
    this.layers = layers;
    // Copies, so that the rest of the file can go.
    this.steps = floats(known).slice();
    this.embeddings = bytes(known * width).slice();
    this.places = floats(places * width).slice();

    this.count = wasm.dross_network_weights(layers, width) >>> 0;
    this.floatCount = wasm.dross_network_floats(layers, width) >>> 0;
    if (file.byteLength - at !== this.count + 4 * this.floatCount) throw new Error("Dross: wrong model size");
    this.weights = wasm.blood_alloc(this.count * 2, 16) >>> 0;
    this.floats = wasm.blood_alloc(this.floatCount * 4, 16) >>> 0;
    if (this.weights === 0 || this.floats === 0) throw new Error("Dross: no memory for the model");
    const whole = new Int16Array(wasm.memory.buffer, this.weights, this.count);
    const rest = new Float32Array(wasm.memory.buffer, this.floats, this.floatCount);
    let wholeTo = 0, restTo = 0;
    const copy = (n: number) => {
      rest.set(floats(n), restTo);
      restTo += n;
    };
    const matrix = (inputs: number, outputs: number) => {
      copy(2 * outputs);
      const weights = bytes(inputs * outputs);
      for (let i = 0; i < weights.length; i++) {
        // From one input after another to pairs: the place in the row of 32 for this input and its neighbour.
        const input = Math.floor(i / GROUP) % PAIR;
        whole[wholeTo + i - input * GROUP - (i % GROUP) + (i % GROUP) * PAIR + input] = weights[i]!;
      }
      wholeTo += weights.length;
    };
    copy(2 * width);
    for (let layer = 0; layer < layers; layer++) {
      for (let i = 0; i < 4; i++) matrix(width, width);
      copy(2 * width);
      matrix(width, inner);
      matrix(inner, width);
      copy(2 * width);
    }
    matrix(width, width);
    copy(width + 1);
    if (wholeTo !== this.count || restTo !== this.floatCount || at !== file.byteLength) throw new Error("Dross: the model doesn't fit the engine");
  }

  /** `undefined` for a post too short to read: the model learned from none that short. */
  read(post: string): Reading | undefined {
    const words = post.replace(/https?:\/\/\S+|[@#]\S+/g, "").match(/\S+/g) ?? [];
    if (words.length < FEWEST_WORDS) return undefined;
    const pieces = this.pieces.read(post);
    const width = this.width;
    const size = pieces.length * width;
    const bytes = (size + width) * 4;
    const at = this.wasm.blood_alloc(bytes, 16) >>> 0;
    if (at === 0) throw new Error("Dross: no memory for a post");
    try {
      const x = new Float32Array(this.wasm.memory.buffer, at, size);
      pieces.forEach((piece, place) => {
        for (let i = 0; i < width; i++) {
          const n = place * width + i;
          x[n] = this.embeddings[piece * width + i]! * this.steps[piece]! + this.places[n]!;
        }
      });
      const kind = at + size * 4;
      const score = this.wasm.dross_network(this.weights, this.count, this.floats, this.floatCount, at, size,
        kind, width, this.layers, width, this.heads, 0, this.layers);
      // A new look at the memory, because it may have grown and moved.
      return { score, vector: Array.from(new Float32Array(this.wasm.memory.buffer, kind, width), (n) => Math.max(-MOST, Math.min(MOST, Math.round(n * STEPS)))) };
    } finally {
      this.wasm.blood_free(at, bytes);
    }
  }
}
