// Installs Dross in Chromium and Firefox and uses it on a page built like X's older site and like its newer one.
// Run `npm run build` first. ONLY=openChromium or ONLY=openFirefox runs one browser, and SITE=older or SITE=newer
// one site.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { openChromium, openFirefox } from "./browsers.mjs";
import { serve } from "./server.mjs";

const SLOP = "Nobody is talking about this.\n\nAI is a game changer.\n\nLet that sink in.\n\nBookmark this and follow me for more.";
/** The model finds this one a little like slop. */
const BORDERLINE = "Reminder: your network is your net worth.";
const FINE = "Finally fixed the bug that's been haunting me since Tuesday. It was a typo.";
const PLAIN = "We planted tomatoes along the south wall and the cat has already dug up two.";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const post = (id, author, text, more) => ({ id: String(id), author, text, ...more });

async function test({ name: browser, x, popup }, newer) {
  const name = `${browser}, ${newer ? "newer" : "older"} site`, shot = (what) => `shots/${browser}-${newer ? "newer" : "older"}-${what}.png`;
  let installed = true;
  const read = async () => {
    // Dross looks at the page once per frame. Two frames and a pause let it finish.
    const look = () => x.run(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 80)))));
    await x.front();
    await look();
    if (installed) await settle();
    await look();
    return x.run(() => fixture.read());
  };
  /** What Dross tells the popup about each tab with X open. */
  const reports = () => popup.run(async () => {
    const tabs = await chrome.tabs.query({});
    return (await Promise.all(tabs.map((tab) => chrome.tabs.sendMessage(tab.id, { report: true }).catch(() => undefined)))).filter(Boolean);
  });
  /** Waits until the model has answered for every post. Fails if Dross never stops asking. */
  const settle = async () => {
    for (const end = Date.now() + 90_000; Date.now() < end; await wait(40)) {
      const tabs = await reports();
      if (tabs.length && tabs.every((tab) => !tab.waiting)) return;
    }
    throw new Error(`After 90 seconds Dross has stopped or is still asking: ${JSON.stringify(await reports())}`);
  };
  const setNewer = () => x.run((value) => { fixture.newer = value; }, newer);
  const show = async (page) => { await x.run((p) => fixture.show(p), page); return read(); };
  const press = async (index, button) => { await x.run((i, b) => fixture.press(i, b), index, button); return read(); };
  const choose = async (selector) => {
    await popup.front();
    await popup.run(async (s) => { document.querySelector(s).click(); await new Promise((done) => setTimeout(done, 80)); }, selector);
    return read();
  };
  const plain = { visible: true, note: null, buttons: [] };
  let passed = 0, total = 0;
  const step = async (title, run) => {
    total++;
    try { await run(); passed++; } catch (error) { console.log(`FAIL ${name}: ${title}\n${error.stack}`); process.exitCode = 1; }
  };

  await setNewer();
  const feed = [post(1, "guru", SLOP), post(2, "ana", FINE), post(3, "bot", BORDERLINE),
    // Dross can't tell who you are on the newer site yet: see docs/MEASUREMENTS.md.
    post(4, "Me", newer ? "The kettle broke, so tea waits until Thursday." : SLOP),
    post(5, "ben", FINE, { quote: SLOP }), post(6, "cat", "", { quote: SLOP })];

  await step("takes clear cases off the page by default, and folds the rest", async () => {
    const [slop, fine, borderline] = await show({ posts: feed });
    assert.deepEqual([slop.visible, slop.note, fine], [false, null, plain]);
    assert.deepEqual([borderline.visible, borderline.buttons], [false, ["Show", "Allow @bot"]]);
    assert.equal(await x.run(() => document.querySelector('[data-testid="cellInnerDiv"], li').offsetHeight), 0, "nothing is left behind");
    await x.picture(shot("remove"));
    await popup.front();
    await popup.run(() => location.reload());
    await wait(500);
    assert.equal(await popup.run(() => document.querySelector("#count").textContent), `${newer ? 5 : 4} read, 2 cleaned up`);
    assert.match(await popup.run(() => document.querySelector("#removed").textContent), /@guruStock phrases, .*Show/);
    await popup.run(() => { document.querySelector("#removed").closest("details").open = true; });
    await popup.picture(shot("popup"));
    await popup.run(() => [...document.querySelectorAll("#removed button")].find((b) => b.ariaLabel.endsWith("@guru")).click());
    const [shown] = await read();
    assert.deepEqual([shown.visible, shown.buttons], [true, ["Allow @guru"]]);
  });

  await step("only adds labels in Label mode", async () => {
    await choose('[name="mode"][value="label"]');
    const [slop, fine, borderline, ...left] = await show({ posts: feed });
    assert.match(slop.note, /^Reads like slop · Stock phrases, .*Engagement bait/);
    assert.deepEqual([slop.visible, borderline.visible], [true, true]);
    assert.equal(borderline.note, "Reads like slop · Overall pattern");
    assert.deepEqual([fine, ...left], [plain, plain, plain, plain], "fine posts, your own posts and quoted slop stay untouched");
    await x.picture(shot("label"));
  });

  await step("leaves Following alone, and notices a change of tab", async () => {
    await x.run(() => fixture.selectTab(1));
    assert.deepEqual(new Set((await read()).map((p) => p.note)), new Set([null]));
    await x.run(() => fixture.selectTab(0));
    assert.ok((await read())[0].note);
  });

  await step("folds only clear cases in Fold mode, and shows one on request", async () => {
    const again = feed.map((item) => ({ ...item, id: `7${item.id}` }));
    await show({ posts: again });
    const [slop, , borderline] = await choose('[name="mode"][value="fold"]');
    assert.match(slop.note, /^Folded: reads like slop · /);
    assert.deepEqual([slop.visible, slop.buttons], [false, ["Show", "Allow @guru"]]);
    assert.equal(borderline.visible, true);
    await x.run(() => document.body.classList.add("dark"));
    await show({ posts: again });
    await x.picture(shot("fold-dark"));
    const [shown] = await press(0, "Show");
    assert.deepEqual([shown.visible, shown.buttons], [true, ["Allow @guru"]]);
    assert.equal(await x.run(() => fixture.opened), 0, "a click on the note must not open the post");
    await x.run(() => document.body.classList.remove("dark"));
  });

  await step("opens the settings from a note, for windows without a toolbar", async () => {
    const count = () => popup.run(async () => (await chrome.tabs.query({})).length);
    const before = await count();
    await x.run(() => fixture.press(2, "Dross settings"));
    await wait(400);
    assert.equal(await count(), before + 1);
    await popup.run(async () => {
      const tabs = await chrome.tabs.query({});
      const own = (await chrome.tabs.getCurrent()).id;
      const page = chrome.runtime.getURL("popup.html");
      await chrome.tabs.remove(tabs.filter((tab) => tab.id !== own && tab.id === Math.max(...tabs.map((t) => t.id)) && page).map((tab) => tab.id));
    });
  });

  await step("spots posts that farm replies", async () => {
    const ask = "What are you building this weekend?";
    const [farmed, asked, reached] = await show({ posts: [
      post(60, "f1", ask, { replies: "258", likes: "102" }), post(61, "f2", ask + " I want to visit", { replies: "9", likes: "12" }),
      post(62, "f3", "The bridge is closed until Monday.", { replies: "1.2K", likes: "900" })] });
    assert.match(farmed.note, /^Folded: reads like spam · Question bait, Far more replies than usual/);
    assert.deepEqual([asked, reached], [plain, plain]);
  });

  await step("allows an account and takes it back", async () => {
    const posts = [post(10, "guru", SLOP)];
    assert.equal((await show({ posts }))[0].visible, false);
    assert.deepEqual((await press(0, "Allow @guru"))[0], plain);
    await popup.run(() => location.reload());
    await wait(500);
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

  await step("folds a reply that gushes and repeats the post", async () => {
    const posts = [post(80, "dev", "Postgres handles queues well until workers start polling thousands of times every second"),
      post(81, "b1", "Such a powerful point! Polling thousands of times every second really hurts Postgres queues and workers."),
      post(82, "b2", "We moved ours to Redis last year after the vacuum process fell behind.")];
    const [opened, echo, reply] = await show({ path: "/dev/status/80", posts });
    assert.deepEqual([opened, reply], [plain, plain]);
    assert.match(echo.note, /Empty praise, Repeats the post/);
  });

  await step("follows X when it reuses or removes an article", async () => {
    await show({ posts: [post(30, "one", SLOP), post(31, "two", SLOP)] });
    await x.run((next) => fixture.recycle(0, next), post(32, "three", "The library closes early on Sunday, so go in the morning."));
    const [reused, kept] = await read();
    assert.deepEqual(reused, plain);
    assert.equal(kept.visible, false);
    await x.run(() => fixture.articles()[1].remove());
    await read();
    assert.equal(await x.run(() => document.querySelectorAll("dross-note").length), 0);
  });

  await step("reads emoji that X draws as images", async () => {
    const [list] = await show({ posts: [post(40, "list", "Bookmark this. My tools:\n[fire] one\n[fire] two\n[fire] three")] });
    assert.match(list.note, /List format/);
  });

  await step("collects examples and clears them", async () => {
    await choose("#collecting");
    await show({ posts: [post(50, "ana", PLAIN)] });
    assert.deepEqual((await press(0, "Fine"))[0].buttons, ["Slop", "Fine*"]);
    const saved = await popup.run(async () => (await chrome.storage.local.get("examples")).examples);
    assert.deepEqual(saved, { 50: { id: "50", text: PLAIN, reply: false, slop: false } });
    assert.deepEqual((await choose("#collecting"))[0], plain, "the buttons go, whatever was chosen");
    await choose("#collecting");
    await popup.run(() => location.reload());
    await wait(500);
    await popup.run(() => { window.confirm = () => false; });
    assert.deepEqual((await choose("#clear"))[0].buttons, ["Slop", "Fine*"], "someone who says no keeps them");
    await popup.run(() => { window.confirm = () => true; });
    assert.deepEqual((await choose("#clear"))[0].buttons, ["Slop", "Fine"]);
    assert.deepEqual((await choose("#collecting"))[0], plain);
  });

  await step("keeps every change when several arrive at once", async () => {
    await popup.run(() => Promise.all(["a", "b", "c", "d"].map((allow) => chrome.runtime.sendMessage({ change: { allow } }))));
    const allowed = () => popup.run(async () => (await chrome.storage.local.get("preferences")).preferences.allowed);
    assert.deepEqual((await allowed()).sort(), ["a", "b", "c", "d"]);
    await popup.run(() => Promise.all(["a", "b", "c", "d"].map((disallow) => chrome.runtime.sendMessage({ change: { disallow } }))));
    assert.deepEqual(await allowed(), []);
    await popup.run(() => Promise.all([["following", true], ["search", false]].map(([surface, on]) => chrome.runtime.sendMessage({ change: { surface, on } }))));
    const { following, search } = await popup.run(async () => (await chrome.storage.local.get("preferences")).preferences.surfaces);
    assert.deepEqual([following, search], [true, false]);
    await popup.run(() => Promise.all([["following", false], ["search", true]].map(([surface, on]) => chrome.runtime.sendMessage({ change: { surface, on } }))));
  });

  await step("judges a post again when its text changes, and one shown twice only once each", async () => {
    await choose('[name="mode"][value="fold"]');
    // The same post, cut short and whole. Each has its own answer, and Dross must stop asking.
    const [short, whole] = await show({ posts: [post(70, "long", FINE, { more: true }), post(70, "long", SLOP)] });
    assert.deepEqual([short.visible, whole.visible], [true, false]);
    assert.deepEqual((await press(1, "Show"))[1].visible, true);
    const praise = "Great point, well said!";
    const copies = [1, 2, 3].map((n) => post(700 + n, `c${n}`, praise));
    assert.match((await show({ path: "/dev/status/1", posts: copies }))[0].note, /Copied text/);
    const other = "We moved ours to Redis last year after the vacuum process fell behind.";
    const changed = await show({ path: "/dev/status/1", posts: copies.map((item) => ({ ...item, text: `${other} ${item.author}${item.id}` })).map((item, i) => (i ? { ...item, text: `${praise} ${i}` } : item)) });
    assert.equal(changed[0].note, null, "what matched the old text no longer counts");
    // The copies stay copies when one of them is also shown whole.
    const both = await show({ path: "/dev/status/1", posts: [...copies, post(701, "c1", other)] });
    assert.deepEqual(both.map((p) => p.note !== null), [true, true, true, false]);
    await choose('[name="mode"][value="remove"]');
  });

  await step("gives back every removed post, however many there are", async () => {
    const posts = Array.from({ length: 230 }, (_, i) => post(3000 + i, `m${i}`, SLOP));
    assert.ok((await show({ posts })).every((p) => !p.visible));
    const listed = (await reports()).flatMap((tab) => tab.removed.map((item) => item.id));
    assert.deepEqual(posts.filter((item) => !listed.includes(item.id)), []);
    const all = await choose('[name="mode"][value="off"]');
    assert.ok(all.every((p) => p.visible && !p.note), "Off brings all of them back");
    await choose('[name="mode"][value="remove"]');
  });

  await step("keeps up with a long page", async () => {
    const posts = Array.from({ length: 300 }, (_, i) => post(1000 + i, `u${i}`, `${FINE} ${i} ${SLOP}`));
    // Measured while the model is still answering, which is when a page is busiest.
    const judged = async () => (await reports()).reduce((sum, tab) => sum + tab.read, 0);
    const before = await judged();
    await x.front();
    await x.run((page) => fixture.show(page), { posts });
    const frames = await x.run(() => new Promise((done) => {
      const times = [];
      let last = performance.now();
      const next = (now) => {
        times.push(now - last); last = now;
        document.querySelector("main").dataset.n = String(times.length);
        document.querySelector("section").append(document.createElement("div"));
        times.length < 30 ? requestAnimationFrame(next) : done(times.slice(1).sort((a, b) => a - b));
      };
      requestAnimationFrame(next);
    }));
    assert.ok(frames[14] < 50, `the median frame took ${frames[14]} ms`);
    await read();
    assert.equal(await judged() - before, 300);
    console.log(`${name}: with 300 new posts on the page, the median frame took ${frames[14].toFixed(1)} ms, the slowest ${frames.at(-1).toFixed(1)} ms`);
  });

  await step("turns off", async () => {
    await show({ posts: feed });
    assert.deepEqual(new Set((await choose('[name="mode"][value="off"]')).map((p) => p.visible && p.note)), new Set([null]));
  });

  await step("brings back what an older copy left hidden", async () => {
    await choose('[name="mode"][value="remove"]');
    await x.run((page) => fixture.leaveBehind(page), { posts: [post(90, "ana", PLAIN), post(91, "guru", SLOP)] });
    await wait(800);
    const [fine, slop] = await read();
    assert.deepEqual([fine, slop.visible], [plain, false]);
    assert.equal(await x.run(() => document.querySelectorAll("dross-note").length), 0);
  });

  // Firefox starts the new script by itself and doesn't let an extension page do it without another permission.
  if (browser === "Chromium") await step("a newer copy of the script takes over", async () => {
    assert.equal((await show({ posts: [post(92, "guru", SLOP)] }))[0].visible, false);
    await popup.run(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://x.com/*" });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    });
    await wait(500);
    assert.equal((await read())[0].visible, false);
    assert.deepEqual((await reports()).map((tab) => tab.removed.length), [1], "only the new copy answers");
    await popup.run(async () => {
      const [tab] = await chrome.tabs.query({ url: "https://x.com/*" });
      await chrome.tabs.sendMessage(tab.id, { show: "92" });
    });
    assert.equal((await read())[0].visible, true);
  });

  await step("gives back an article that X turns into something else", async () => {
    await show({ posts: [post(93, "guru", SLOP), post(94, "guru", SLOP)] });
    await x.run(() => {
      const [article] = fixture.articles();
      article.id = "changed";
      article.removeAttribute("data-testid");
      article.removeAttribute("data-navigation-stop");
    });
    await read();
    assert.ok(await x.run(() => document.querySelector("#changed").getClientRects().length > 0));
  });

  await step("notices when the replies under a post pile up", async () => {
    const [quiet] = await show({ posts: [post(95, "farm", "What are you building this weekend? I want to visit", { replies: "19", likes: "12" })] });
    assert.deepEqual(quiet, plain);
    await x.run(() => {
      let node = fixture.articles()[0].querySelector('[data-testid="reply"], [data-engagement-action="reply"]');
      while (node.firstChild) node = node.firstChild;
      node.nodeValue = "258";
    });
    assert.equal((await read())[0].visible, false);
  });

  await step("drops questions about posts that are gone", async () => {
    await x.front();
    await x.run((page) => fixture.show(page), { posts: Array.from({ length: 200 }, (_, i) => post(5000 + i, `q${i}`, `${PLAIN} ${"word ".repeat(i % 60)}${i}`)) });
    await wait(150);
    await x.run((page) => fixture.show(page), { posts: [post(96, "guru", SLOP)] });
    await wait(150);
    const waiting = (await reports()).reduce((sum, tab) => sum + tab.waiting, 0);
    assert.ok(waiting <= 2, `${waiting} still waiting`);
    assert.equal((await read())[0].visible, false);
  });

  await step("uninstalling puts an open page back", async () => {
    await x.run(() => location.reload());
    await wait(800);
    await setNewer();
    await choose('[name="mode"][value="remove"]');
    assert.equal((await show({ posts: [post(91, "guru", SLOP), post(92, "bot", BORDERLINE)] }))[0].visible, false);
    await popup.run(() => { setTimeout(() => chrome.management.uninstallSelf(), 50); });
    installed = false;
    // Nothing on the page changes. Dross looks every 2 seconds whether it is still installed.
    await wait(3000);
    assert.deepEqual(await read(), [plain, plain]);
  });

  console.log(`${name}: ${passed} of ${total} passed`);
}

await mkdir("shots", { recursive: true });
const server = await serve();
const browsers = [openChromium, openFirefox].filter((open) => !process.env.ONLY || open.name === process.env.ONLY);
const results = await Promise.allSettled(browsers.flatMap((open) => ["older", "newer"].filter((site) => (process.env.SITE ?? site) === site).map(async (site) => {
  const browser = await open(server.port);
  try { await test(browser, site === "newer"); } finally { await browser.close(); }
})));
for (const result of results) if (result.status === "rejected") { console.log("FAIL", result.reason); process.exitCode = 1; }
server.close();
process.exit();
