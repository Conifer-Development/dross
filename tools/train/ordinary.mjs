// Makes extension/ordinary.bin: how the model sees a mix of public posts, without their text. Dross uses it to keep one
// person's marks from changing how it reads everything else. Run it again for each new model.
//
//   node tools/train/ordinary.mjs posts.json    where posts.json is a list of { text }, unseen by the measurements
import { readFile, writeFile } from "node:fs/promises";
import { loadEngine } from "../engine.mjs";

const { network } = await (await loadEngine()).loadModel();
const read = JSON.parse(await readFile(process.argv[2], "utf8")).flatMap(({ text }) => network.read(text) ?? []);
const width = read[0].vector.length;
await writeFile(new URL("../../extension/ordinary.bin", import.meta.url), Buffer.concat([
  Buffer.from(Uint32Array.of(read.length, width).buffer),
  Buffer.from(Float32Array.from(read, ({ score }) => score).buffer),
  ...read.map(({ vector }) => Buffer.from(Int8Array.from(vector).buffer)),
]));
console.log(`${read.length} posts, ${read.filter(({ score }) => score >= 0).length} of them slop to the model`);
