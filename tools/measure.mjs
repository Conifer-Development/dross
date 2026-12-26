// Scores a file with one post per line and prints how often each verdict and signal comes up.
//   node tools/measure.mjs posts.txt [--show 20] [--reply]
import { readFile } from "node:fs/promises";
import { loadEngine, SIGNALS } from "./engine.mjs";

const args = process.argv.slice(2);
const show = args.includes("--show") ? Number(args[args.indexOf("--show") + 1]) : 0;
const context = args.includes("--reply") ? 1 : 0;
const engine = await loadEngine();
const posts = (await readFile(args[0], "utf8")).split("\n").filter((l) => l.trim());

const percent = (n) => `${n} of ${posts.length} (${((100 * n) / posts.length).toFixed(2)}%)`;
for (const [level, name] of ["relaxed", "balanced", "strict"].entries()) {
  const all = posts.map((p) => engine.score(p, { context, level }));
  console.log(`${name.padEnd(9)} labelled ${percent(all.filter((r) => r.verdict > 0).length)}, hidden ${percent(all.filter((r) => r.verdict === 2).length)}`);
}
const all = posts.map((p) => engine.score(p, { context }));
for (const [bit, name] of SIGNALS.entries()) {
  const n = all.filter((r) => (r.signals >> bit) & 1).length;
  if (n) console.log(`  ${name.padEnd(20)} ${percent(n)}`);
}
for (const [i, r] of [...all.entries()].filter(([, r]) => r.verdict > 0).slice(0, show))
  console.log(`${r.verdict === 2 ? "HIDE " : "label"} ${r.score} [${SIGNALS.filter((_, b) => (r.signals >> b) & 1)}] ${posts[i].slice(0, 180)}`);
