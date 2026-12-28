// The learned model: loads its file and runs it in the engine. It takes tens of megabytes, so only the background page
// holds one, and tabs ask it. `tools/train/` makes the file.
import { Pieces } from "./pieces.ts";

export interface NetworkExports {
  memory: WebAssembly.Memory;
  blood_alloc(size: number, align: number): number;
  blood_free(at: number, size: number): void;
  dross_network(weights: number, count: number, pieces: number, size: number, layers: number): number;
  dross_network_size(layers: number): number;
}

const WIDTH = 384;
const INNER = 1536;
/** Weights are stored in groups of this many outputs, as `network.blood` reads them. */
const GROUP = 16;
/** Links, names and hashtags don't count. */
const FEWEST_WORDS = 3;

/**
 * The file: how many pieces, layers and places, and the length of the list of pieces; that list; the pieces' embeddings; the
 * places' embeddings; then the weights in the order `network.blood` gives. A matrix is one step size for each output, the
 * shifts, then one signed byte for each weight. Everything else is 32-bit floats.
 */
export class Network {
  private readonly wasm: NetworkExports;
  private readonly pieces: Pieces;
  private readonly layers: number;
  private readonly steps: Float32Array;
  private readonly embeddings: Int8Array;
  private readonly places: Float32Array;
  private readonly weights: number;
  private readonly count: number;

  constructor(wasm: NetworkExports, file: ArrayBuffer) {
    this.wasm = wasm;
    let at = 0;
    const floats = (n: number) => new Float32Array(file, (at += n * 4) - n * 4, n);
    const bytes = (n: number) => {
      const from = at;
      at += Math.ceil(n / 4) * 4;
      return new Int8Array(file, from, n);
    };
    const [known, layers, places, size] = new Uint32Array(file, (at += 16) - 16, 4) as unknown as [number, number, number, number];
    this.pieces = new Pieces(new TextDecoder().decode(bytes(size)).split("\n"));
    this.layers = layers;
    // Copies, so that the rest of the file can go.
    this.steps = floats(known).slice();
    this.embeddings = bytes(known * WIDTH).slice();
    this.places = floats(places * WIDTH).slice();

    this.count = wasm.dross_network_size(layers) >>> 0;
    this.weights = wasm.blood_alloc(this.count * 4, 16) >>> 0;
    if (this.weights === 0) throw new Error("Dross: no memory for the model");
    const out = new Float32Array(wasm.memory.buffer, this.weights, this.count);
    let to = 0;
    const copy = (n: number) => {
      out.set(floats(n), to);
      to += n;
    };
    const matrix = (inputs: number, outputs: number) => {
      const steps = floats(outputs), shifts = floats(outputs), weights = bytes(inputs * outputs);
      for (let group = 0, i = 0; group < outputs; group += GROUP)
        for (const end = i + inputs * GROUP; i < end; i++) out[to + i] = weights[i]! * steps[group + (i % GROUP)]!;
      to += weights.length;
      out.set(shifts, to);
      to += outputs;
    };
    copy(2 * WIDTH);
    for (let layer = 0; layer < layers; layer++) {
      for (let i = 0; i < 4; i++) matrix(WIDTH, WIDTH);
      copy(2 * WIDTH);
      matrix(WIDTH, INNER);
      matrix(INNER, WIDTH);
      copy(2 * WIDTH);
    }
    matrix(WIDTH, WIDTH);
    copy(WIDTH + 1);
    if (to !== this.count || at !== file.byteLength) throw new Error("Dross: the model doesn't fit the engine");
  }

  /** Above 0 is more like slop than not. `undefined` for a post too short to read: it learned from none that short. */
  score(post: string): number | undefined {
    const words = post.replace(/https?:\/\/\S+|[@#]\S+/g, "").match(/\S+/g) ?? [];
    if (words.length < FEWEST_WORDS) return undefined;
    const pieces = this.pieces.read(post);
    const size = pieces.length * WIDTH;
    const at = this.wasm.blood_alloc(size * 4, 16) >>> 0;
    if (at === 0) throw new Error("Dross: no memory for a post");
    try {
      const x = new Float32Array(this.wasm.memory.buffer, at, size);
      pieces.forEach((piece, place) => {
        for (let i = 0; i < WIDTH; i++) {
          const n = place * WIDTH + i;
          x[n] = this.embeddings[piece * WIDTH + i]! * this.steps[piece]! + this.places[n]!;
        }
      });
      return this.wasm.dross_network(this.weights, this.count, at, size, this.layers);
    } finally {
      this.wasm.blood_free(at, size * 4);
    }
  }
}
