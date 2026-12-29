// Checks that the engine runs the model as PyTorch did, on posts written for this test. `tools/train/browser.py` writes
// tests/network.json together with the model.
import assert from "node:assert/strict";
import { Network } from "../extension/src/network.ts";
import { readFile } from "node:fs/promises";
import { loadEngine } from "../tools/engine.mjs";

/** The file keeps one byte for each weight, which moves scores a little: about 0.30 at most here, on text no one would post. */
const CLOSE = 0.35;

const { network } = await (await loadEngine()).loadModel();
const samples = JSON.parse(await readFile(new URL("network.json", import.meta.url), "utf8"));
let wrong = 0, widest = 0;
for (const { text, pieces, score } of samples) {
  const cut = network.pieces.read(text), got = network.read(text)?.score;
  if (got === undefined && text.trim().split(/\s+/).length < 3) continue;
  widest = Math.max(widest, Math.abs(got - score));
  if (Math.abs(got - score) < CLOSE && String(cut) === String(pieces)) continue;
  wrong++;
  console.log(`WRONG ${got?.toFixed(2)}, not ${score.toFixed(2)}: ${JSON.stringify(text.slice(0, 80))}`);
}
const start = performance.now();
for (const { text } of samples) network.read(text);
console.log(`Network: ${samples.length - wrong} of ${samples.length} posts agree, at most ${widest.toFixed(2)} apart, ${((performance.now() - start) / samples.length).toFixed(0)} ms each`);
process.exitCode = wrong ? 1 : 0;

// Stop on either side of the mean and continue on the same row states.
// Interpose at the Wasm boundary so both runs use the real tokenizer and loader.
const wasm = network.wasm;
const split = new Network({
  ...wasm,
  dross_network(...args) {
    const inputs = args.slice(0, 11);
    assert.equal(wasm.dross_network(...inputs, 0, 4), 0);
    assert.equal(wasm.dross_network(...inputs, 4, 7), 0);
    assert.ok(new Float32Array(wasm.memory.buffer, args[6], args[7]).some(n => n !== 0));
    return wasm.dross_network(...inputs, 7, args[8]);
  },
}, new Uint8Array(await readFile("extension/model.bin")).buffer);
for (const text of ["we went home", "we went home ".repeat(42)]) {
  assert.deepEqual(split.read(text), network.read(text));
}

// A one-layer model with zero weights returns its final bias at either width.
// Its vocabulary has four entries including the start and end markers.
for (const [width, heads] of [[512, 8], [768, 12]]) {
  const bytes = 28 + 8 + 4 * 4 + 4 * width + 128 * width * 4 + 13 * width ** 2 + (27 * width + 1) * 4;
  const file = new ArrayBuffer(bytes);
  new Uint32Array(file, 0, 7).set([0, width, heads, 4, 1, 128, 7]);
  new Uint8Array(file, 28, 7).set(new TextEncoder().encode("a\nb\nc\nd"));
  new Float32Array(file, bytes - 4)[0] = 0.25;
  const got = new Network(wasm, file).read("a b a");
  assert.equal(got.score, 0.25);
  assert.equal(got.vector.length, width);
  new Uint32Array(file)[2] = 7;
  assert.throws(() => new Network(wasm, file), /invalid model shape/);
}
