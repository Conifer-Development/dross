// Prints how often Dross marks a set of posts, and why.
//   node tools/measure.mjs posts.txt [--show 20] [--reply]     one post per line
//   node tools/measure.mjs posts.json [--show 20] [--reply]    ["text"]
import { readFile } from "node:fs/promises";
import { loadEngine, SIGNALS } from "./engine.mjs";

const args = process.argv.slice(2);
const show = args.includes("--show") ? Number(args[args.indexOf("--show") + 1]) : 0;
const context = args.includes("--reply") ? 1 : 0;
const engine = await (await loadEngine()).loadModel();
const file = await readFile(args[0], "utf8");
const posts = args[0].endsWith(".json") ? JSON.parse(file) : file.split("\n").filter((l) => l.trim());

const percent = (n) => `${n} of ${posts.length} (${((100 * n) / posts.length).toFixed(2)}%)`;
for (const [level, name] of ["relaxed", "balanced", "strict"].entries()) {
  const all = posts.map((p) => engine.judge(p, { context, level }));
  const count = (run) => percent(all.filter(run).length);
  console.log(`${name.padEnd(9)} marked ${count((r) => r.verdict !== "fine")}, removed ${count((r) => r.verdict === "strong")}; by signals alone ${count((r) => r.rules !== "fine")}`);
}
const all = posts.map((p) => engine.judge(p, { context }));
for (const [bit, name] of SIGNALS.entries()) {
  const n = all.filter((r) => (r.signals >> bit) & 1).length;
  if (n) console.log(`  ${name.padEnd(20)} ${percent(n)}`);
}
for (const [i, r] of [...all.entries()].filter(([, r]) => r.verdict !== "fine").slice(0, show))
  console.log(`${r.verdict.padEnd(10)} ${r.learned?.toFixed(1)} [${SIGNALS.filter((_, b) => (r.signals >> b) & 1)}] ${posts[i].slice(0, 180)}`);
