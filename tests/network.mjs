// Checks that the engine runs the model as PyTorch did, on posts written for this test. `tools/train/browser.py` writes
// tests/network.json together with the model.
import { readFile } from "node:fs/promises";
import { loadEngine } from "../tools/engine.mjs";

/** The file keeps one byte for each weight, which moves scores a little: 0.3 at most here, on text no one would post. */
const CLOSE = 0.4;

const { network } = await (await loadEngine()).loadModel();
const samples = JSON.parse(await readFile(new URL("network.json", import.meta.url), "utf8"));
let wrong = 0, widest = 0;
for (const { text, pieces, score } of samples) {
  const cut = network.pieces.read(text), got = network.score(text);
  if (got === undefined && text.trim().split(/\s+/).length < 3) continue;
  widest = Math.max(widest, Math.abs(got - score));
  if (Math.abs(got - score) < CLOSE && String(cut) === String(pieces)) continue;
  wrong++;
  console.log(`WRONG ${got.toFixed(2)}, not ${score.toFixed(2)}: ${JSON.stringify(text.slice(0, 80))}`);
}
const start = performance.now();
for (const { text } of samples) network.score(text);
console.log(`Network: ${samples.length - wrong} of ${samples.length} posts agree, at most ${widest.toFixed(2)} apart, ${((performance.now() - start) / samples.length).toFixed(0)} ms each`);
process.exitCode = wrong ? 1 : 0;
