// Checks the signals and the model together on posts written for this test. They show what Dross is meant to do. They don't measure how well it
// does on real posts: see docs/MEASUREMENTS.md for that.
import { loadEngine, SIGNALS } from "../tools/engine.mjs";

const REPLY = 1, ECHO = 8, REPLY_HEAVY = 16;

/** Should be marked on Balanced. */
const BAD = [
  ["Show off what you've been building.\n\nDrop your URL.", REPLY_HEAVY],
  ["What are you building this weekend?", REPLY_HEAVY],
  ["Name a tool you can't live without. Wrong answers only."],
  ["\u{1f6a8} BREAKING: this new model just killed video editors"],
  ["Spreadsheets are cooked. This is insane, you need to see this"],
  ["9 AI tools that feel illegal to know:\n\n1. one\n2. two\n3. three\n4. four"],
  ["I analyzed 500 landing pages.\n\nHere's what nobody tells you.\n\nBookmark this."],
  ["Comment \"GUIDE\" and I'll send you the full playbook. Must be following."],
  ["This tool is how I edit now. Try it free, no credit card. Link below"],
  ["Grab your spot! Lifetime deal ends tonight, before the price goes up"],
  ["Giving away $5,000 to one person who reposts this. Must follow."],
  ["gm", REPLY_HEAVY],
  ["Road to 10k! Only 300 followers away. Follow for more"],
  ["I went from 0 to 12k followers in 90 days. Here's how, a thread"],
  ["Most people have no idea.\n\nIt's not about talent. It's about systems.\n\nLet that sink in."],
  ["Such a powerful reminder! This really highlights how much culture matters.", REPLY],
  ["This perfectly captures why distribution beats product. Curious how you approach it?", REPLY],
  ["Great insight! Queues fail when workers start polling thousands of times every second", REPLY | ECHO],
  ["quit my job, passive income from my phone, dm me"],
  ["Agree or disagree? Overrated or underrated?"],
  ["Day 14 of posting until I get 1000 followers. Follow for daily updates"],
];

/** Should be marked on Balanced, and isn't yet. Move one up when it is. */
const KNOWN_MISSES = [
  ["OpenAI is officially dead. Game over for search"],
];

/** Should be left alone on Balanced. */
const GOOD = [
  ["shipped the new parser today. 3x faster on our logs, one ugly regression left"],
  ["We raised our seed round. Thank you to everyone who took a chance on us early."],
  ["my flight has wifi and I am still going to sleep"],
  ["Anyone know why Postgres picks a seq scan here? Table has 40M rows and a matching index."],
  ["The paper is good, but table 3 compares against a baseline from 2023, which flatters the result."],
  ["We're hiring two backend engineers in New York. Rust helps, curiosity helps more. Email me."],
  ["new blog post: how we cut cold starts from 900 ms to 80 ms"],
  ["Is anyone else seeing timeouts from the registry this morning?"],
  ["Release notes:\n- faster start\n- fewer crashes\n- dark mode"],
  ["Merry Christmas from all of us. Go close your laptop."],
  ["The Knicks are going to break my heart again"],
  ["I was wrong about this. The benchmark had a caching bug and the real gain is 8%, not 40%."],
  ["We take the project down today after a legal letter. The code stays with its authors."],
  ["honestly the hardest part of the job is saying no to good ideas"],
  ["Our API was down for 14 minutes. A certificate expired. We now alert 30 days ahead."],
  ["tried the new model on our eval set. better at refactors, worse at long shell sessions"],
  ["What a game. That last shot was ridiculous."],
  ["Reading a book about bridges and now I notice every bearing"],
  ["GPUs are on backorder until March, so we rewrote the loader instead"],
  ["the open source release is up. it reads your config and prints what it would change", REPLY_HEAVY],
  ["Good morning from Lisbon. The light here is unfair."],
  ["That didn't match what we saw. Ours fell over at 2k connections, not 10k.", REPLY],
  ["thanks, fixed in main", REPLY],
  ["Great point about the vacuum settings, we hit the same wall and ended up partitioning", REPLY],
  ["lol same", REPLY],
  ["I don't agree. The tax falls on tenants in the end.", REPLY],
];

const engine = await (await loadEngine()).loadModel();
let wrong = 0;
for (const [posts, bad] of [[BAD, true], [GOOD, false]]) {
  for (const [text, context = 0] of posts) {
    const { verdict, learned, signals } = engine.judge(text, { context });
    if ((verdict !== "fine") === bad) continue;
    wrong++;
    console.log(`${bad ? "MISSED" : "WRONG "} ${learned?.toFixed(1)} [${SIGNALS.filter((_, bit) => (signals >> bit) & 1)}] ${JSON.stringify(text)}`);
  }
}
for (const [text, context = 0] of KNOWN_MISSES) {
  if (engine.judge(text, { context }).verdict === "fine") console.log(`Known miss: ${JSON.stringify(text)}`);
  else {
    wrong++;
    console.log(`FIXED, so move it up: ${JSON.stringify(text)}`);
  }
}
console.log(`Posts: ${BAD.length + GOOD.length - wrong} of ${BAD.length + GOOD.length} as intended`);
process.exitCode = wrong ? 1 : 0;
