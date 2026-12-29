// Checks what Dross learns from one person's marks. Every post here is made up.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Learner, lean, leanOfAuthor } from "../extension/src/taste.ts";
import { loadEngine } from "../tools/engine.mjs";

const { network } = await (await loadEngine()).loadModel();
const file = await readFile(new URL("../extension/ordinary.bin", import.meta.url));
const learner = new Learner(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const read = (slop, ...texts) => texts.map((text) => ({ ...network.read(text), slop }));
const after = (taste, text) => { const { score, vector } = network.read(text); return score + (taste ? lean(taste, vector) : 0); };

const COINS = read(true, "Bitcoin holding 90k like it is nothing. Next stop 120.", "ETH staking yields are up again this week.",
  "Solana had 60M transactions yesterday, quietly.", "BTC and ETH both green today, alts still asleep.",
  "Stacked more SOL this morning while the chart looked boring.");
const MIXED = read(true, "The museum is free on the first Sunday of the month.", "My sister finally passed her driving test.",
  "Rain all week, so the game moved to Saturday.", "Is anyone else's oven five degrees off?", "Reading the new Ishiguro on the train.");
const ORDINARY = ["Their cat sleeps in the sink whenever it rains.", "We moved ours to Redis last year after the vacuum process fell behind.",
  "Finally fixed the bug that's been haunting me since Tuesday. It was a typo.", "The library closes early on Sunday, so go in the morning."];

const tests = {
  "marks with something in common teach a kind of post"() {
    const taste = learner.learn(COINS);
    for (const text of ["Bitcoin dominance keeps climbing while alts bleed.", "ETH broke resistance, BTC next."]) {
      assert.ok(after(undefined, text) < 0 && after(taste, text) >= 0, `${text} ${after(taste, text)}`);
    }
    for (const text of ORDINARY) assert.ok(after(taste, text) < 0, text);
  },
  "a few marks, or marks with nothing in common, teach nothing"() {
    assert.equal(learner.learn([]), undefined);
    assert.equal(learner.learn(COINS.slice(0, 1)), undefined);
    assert.equal(learner.learn(MIXED), undefined);
  },
  "marks that say the model was right change nothing"() {
    assert.equal(learner.learn(COINS.map((lesson) => ({ ...lesson, slop: false }))), undefined);
  },
  "many marks are learned quickly"() {
    const many = Array.from({ length: 400 }, (_, i) => ({ ...[...COINS, ...MIXED][i % 10], slop: i % 10 < 5 }));
    const start = performance.now();
    learner.learn(many);
    assert.ok(performance.now() - start < 5000, `${performance.now() - start} ms`);
  },
  "marks on an author lean their other posts a little, up to a limit"() {
    assert.deepEqual([0, 1, -1, 9].map(leanOfAuthor), [0, 0.8, -0.8, 1.6]);
  },
};
let failed = 0;
for (const [title, run] of Object.entries(tests)) {
  try { run(); } catch (error) { failed++; console.log(`FAIL ${title}\n${error.stack}`); }
}
console.log(`Taste: ${Object.keys(tests).length - failed} of ${Object.keys(tests).length} passed`);
process.exitCode = failed ? 1 : 0;
