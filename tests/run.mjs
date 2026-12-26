// Installs Dross in Chromium and Firefox and uses it on a page built like X. Run `npm run build` first.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:https";
import { openChromium, openFirefox } from "./browsers.mjs";

const SLOP = "Nobody is talking about this.\n\nAI is a game changer.\n\nLet that sink in.\n\nBookmark this and follow me for more.";
const BORDERLINE = "As an AI language model, I can't have opinions on this.";
const FINE = "Finally fixed the bug that's been haunting me since Tuesday. It was a typo.";
const PLAIN = "We planted tomatoes along the south wall and the cat has already dug up two.";
const post = (id, author, text, more) => ({ id: String(id), author, text, ...more });

async function test({ name, x, popup }) {
  const read = async () => {
    // Dross looks at the page once per frame. Two frames and a pause let it finish.
    await x.front();
    await x.run(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 80)))));
    return x.run(() => fixture.read());
  };
  const show = async (page) => { await x.run((p) => fixture.show(p), page); return read(); };
  const press = async (index, button) => { await x.run((i, b) => fixture.press(i, b), index, button); return read(); };
  const choose = async (selector) => {
    await popup.front();
    await popup.run(async (s) => { document.querySelector(s).click(); await new Promise((done) => setTimeout(done, 80)); }, selector);
    return read();
  };
  const plain = { visible: true, note: null, buttons: [] };
  let passed = 0;
  const step = async (title, run) => {
    try { await run(); passed++; } catch (error) { console.log(`FAIL ${name}: ${title}\n${error.stack}`); process.exitCode = 1; }
  };

  const feed = [post(1, "guru", SLOP), post(2, "ana", FINE), post(3, "bot", BORDERLINE), post(4, "Me", SLOP),
    post(5, "ben", FINE, { quote: SLOP }), post(6, "cat", "", { quote: SLOP })];

  await step("labels slop and hides nothing by default", async () => {
    const [slop, fine, borderline, ...left] = await show({ posts: feed });
    assert.match(slop.note, /^Reads like slop · .*Stock phrases.*Engagement bait/);
    assert.deepEqual([slop.visible, borderline.visible], [true, true]);
    assert.equal(borderline.note, "Reads like slop · Chatbot leftovers");
    assert.deepEqual([fine, ...left], [plain, plain, plain, plain], "fine posts, your own posts and quoted slop stay untouched");
    await x.picture(`shots/${name}-label.png`);
  });

  await step("leaves Following alone, and notices a change of tab", async () => {
    await x.run(() => fixture.selectTab(1));
    assert.deepEqual(new Set((await read()).map((p) => p.note)), new Set([null]));
    await x.run(() => fixture.selectTab(0));
    assert.ok((await read())[0].note);
  });

  await step("filters only clear cases, and shows one on request", async () => {
    const [slop, , borderline] = await choose('[name="mode"][value="filter"]');
    assert.match(slop.note, /^Filtered: reads like slop · /);
    assert.deepEqual([slop.visible, slop.buttons], [false, ["Show", "Allow @guru"]]);
    assert.equal(borderline.visible, true);
    await x.run(() => document.body.classList.add("dark"));
    await show({ posts: feed });
    await x.picture(`shots/${name}-filter-dark.png`);
    const [shown] = await press(0, "Show");
    assert.deepEqual([shown.visible, shown.buttons], [true, ["Allow @guru"]]);
    assert.equal(await x.run(() => fixture.opened), 0, "a click on the note must not open the post");
    await x.run(() => document.body.classList.remove("dark"));
  });

  await step("counts posts for the popup", async () => {
    const counts = await popup.run(async () => {
      const tabs = await chrome.tabs.query({});
      const answers = await Promise.all(tabs.map((tab) => chrome.tabs.sendMessage(tab.id, "counts").catch(() => undefined)));
      return answers.find(Boolean);
    });
    assert.deepEqual(counts, { labelled: 2, filtered: 0 });
  });

  await step("allows an account and takes it back", async () => {
    const posts = [post(10, "guru", SLOP)];
    assert.equal((await show({ posts }))[0].visible, false);
    assert.deepEqual((await press(0, "Allow @guru"))[0], plain);
    await popup.run(() => location.reload());
    await new Promise((done) => setTimeout(done, 500));
    assert.equal(await popup.run(() => document.querySelector("#allowed li").firstChild.textContent), "@guru");
    assert.equal((await choose("#allowed button"))[0].visible, false);
  });

  await step("never filters the opened post or its author, and catches copied replies", async () => {
    const praise = "Great point, well said!";
    const thread = [post(20, "Guru", SLOP), post(21, "guru", SLOP), post(22, "a1", praise), post(23, "a2", praise)];
    const two = await show({ path: "/Guru/status/20", posts: thread });
    assert.deepEqual(two.map((p) => p.visible), [true, true, true, true]);
    assert.deepEqual([two[2].note, two[3].note], [null, null], "two equal replies mean nothing");
    const three = await show({ path: "/Guru/status/20", posts: [...thread, post(24, "a3", praise)] });
    assert.deepEqual(three.map((p) => p.visible), [true, true, false, false, false]);
    assert.match(three[2].note, /Empty praise, Copied text/);
  });

  await step("follows X when it reuses or removes an article", async () => {
    await show({ posts: [post(30, "one", SLOP), post(31, "two", SLOP)] });
    await x.run((next) => fixture.recycle(0, next), post(32, "three", "The library closes early on Sunday, so go in the morning."));
    const [reused, kept] = await read();
    assert.deepEqual(reused, plain);
    assert.equal(kept.visible, false);
    await x.run(() => document.querySelectorAll("article")[1].remove());
    await read();
    assert.equal(await x.run(() => document.querySelectorAll("dross-note").length), 0);
  });

  await step("reads emoji that X draws as images", async () => {
    const [list] = await show({ posts: [post(40, "list", "Bookmark this. My tools:\n[fire] one\n[fire] two\n[fire] three")] });
    assert.match(list.note, /Emoji list/);
  });

  await step("collects examples and clears them", async () => {
    await choose("#collecting");
    await show({ posts: [post(50, "ana", PLAIN)] });
    assert.deepEqual((await press(0, "Fine"))[0].buttons, ["Slop", "Fine*"]);
    const saved = await popup.run(async () => (await chrome.storage.local.get("examples")).examples);
    assert.deepEqual(saved, { 50: { id: "50", text: PLAIN, reply: false, slop: false } });
    await popup.run(() => chrome.storage.local.remove("examples"));
    assert.deepEqual((await read())[0].buttons, ["Slop", "Fine"]);
    assert.deepEqual((await choose("#collecting"))[0], plain);
  });

  await step("keeps up with a long page", async () => {
    const posts = Array.from({ length: 300 }, (_, i) => post(1000 + i, `u${i}`, `${FINE} ${i} ${SLOP}`));
    await show({ posts });
    const frames = await x.run(() => new Promise((done) => {
      const times = [];
      let last = performance.now();
      const next = (now) => {
        times.push(now - last); last = now;
        document.querySelector("main").dataset.n = String(times.length);
        document.querySelector("section").append("");
        times.length < 30 ? requestAnimationFrame(next) : done(times.slice(1).sort((a, b) => a - b));
      };
      requestAnimationFrame(next);
    }));
    console.log(`${name}: with 300 posts on the page, the median frame took ${frames[14].toFixed(1)} ms, the slowest ${frames.at(-1).toFixed(1)} ms`);
  });

  await step("turns off", async () => {
    await show({ posts: feed });
    assert.deepEqual(new Set((await choose('[name="mode"][value="off"]')).map((p) => p.visible && p.note)), new Set([null]));
    await choose('[name="mode"][value="filter"]');
    await popup.picture(`shots/${name}-popup.png`);
  });

  console.log(`${name}: ${passed} of 11 passed`);
}

await mkdir("shots", { recursive: true });
await mkdir("build", { recursive: true });
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=x.com",
  "-keyout", "build/test.key", "-out", "build/test.crt"], { stdio: "ignore" });
const files = { "/fixture.js": "text/javascript", "/fixture.css": "text/css" };
const server = createServer({ key: await readFile("build/test.key"), cert: await readFile("build/test.crt") }, async (request, response) => {
  const file = files[request.url] ? request.url : "/fixture.html";
  // Tighter than X's own policy, so passing here means X's policy is fine too.
  response.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self'");
  response.setHeader("content-type", files[file] ?? "text/html");
  response.end(await readFile(`tests${file}`));
}).listen(0, "127.0.0.1");
await new Promise((done) => server.once("listening", done));

const { port } = server.address();
const results = await Promise.allSettled([openChromium, openFirefox].map(async (open) => {
  const browser = await open(port);
  try { await test(browser); } finally { await browser.close(); }
}));
for (const result of results) if (result.status === "rejected") { console.log("FAIL", result.reason); process.exitCode = 1; }
server.close();
process.exit();
