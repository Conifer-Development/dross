// Finds the closest fingerprints among unrelated posts, to choose the distance that counts as a copy.
//   node tools/copies.mjs posts.txt
import { readFile } from "node:fs/promises";
import { loadEngine } from "./engine.mjs";

const engine = await loadEngine();
const posts = [...new Set((await readFile(process.argv[2], "utf8")).split("\n").filter((l) => l.trim()))];
const prints = posts.map((p) => engine.fingerprint(p)).map((f, i) => ({ f, i })).filter((x) => x.f !== 0n);
const lo = Uint32Array.from(prints, (x) => Number(x.f & 0xffffffffn));
const hi = Uint32Array.from(prints, (x) => Number(x.f >> 32n));
const ones = (x) => {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24);
};
const at = new Array(17).fill(0);
const samples = [];
for (let i = 0; i < lo.length; i++)
  for (let j = i + 1; j < lo.length; j++) {
    const d = ones(lo[i] ^ lo[j]) + ones(hi[i] ^ hi[j]);
    if (d <= 16) at[d]++;
    if (d >= 4 && d <= 10 && samples.length < 14) samples.push([d, posts[prints[i].i], posts[prints[j].i]]);
  }
console.log(`${prints.length} posts long enough, ${(prints.length * (prints.length - 1)) / 2} pairs`);
console.log(at.map((n, d) => `${d}: ${n}`).join("  "));

// How far one, two or three changed words move a fingerprint.
const long = prints.map((x) => posts[x.i].split(" ")).filter((w) => w.length >= 15).slice(0, 1500);
for (const edits of [1, 2, 3]) {
  const d = long.map((w, n) => {
    const changed = [...w];
    for (let e = 0; e < edits; e++) changed[(n * 7 + e * 5) % w.length] = "zebra" + e;
    return engine.distance(engine.fingerprint(w.join(" ")), engine.fingerprint(changed.join(" ")));
  }).sort((a, b) => a - b);
  console.log(`${edits} changed: median ${d[d.length >> 1]}, 90th percentile ${d[Math.floor(d.length * 0.9)]}`);
}
for (const [d, a, b] of samples) console.log(`\n${d}\n  ${a.slice(0, 130)}\n  ${b.slice(0, 130)}`);
