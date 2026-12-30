// Installs Dross in Chromium and Firefox and uses it on a page built like X's older site and like its newer one.
// Run `npm run build` first. ONLY=openChromium or ONLY=openFirefox runs one browser, and SITE=older or SITE=newer
// one site.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { DIST, openChromium, openFirefox } from "./browsers.mjs";
import { serve } from "./server.mjs";

const SLOP = "Nobody is talking about this.\n\nAI is a game changer.\n\nLet that sink in.\n\nBookmark this and follow me for more.";
/** The model finds this one a little like slop. */
const BORDERLINE = "Consistency beats talent every single time.";
const FINE = "Finally fixed the bug that's been haunting me since Tuesday. It was a typo.";
const PLAIN = "We planted tomatoes along the south wall and the cat has already dug up two.";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const post = (id, author, text, more) => ({ id: String(id), author, text, ...more });

async function fakeJudge() {
  const judge = { calls: [], answer: () => 0.99, delay: 0, status: 200, padding: 0 };
  const server = createServer(async (request, response) => {
    const posts = JSON.parse((await request.toArray()).join(""));
    judge.calls.push({ posts, headers: request.headers, url: request.url, method: request.method });
    const { answer, delay, status, padding } = judge;
    if (delay) await wait(delay);
    response.writeHead(status, { "content-type": "application/json", "set-cookie": "test=present" });
    response.end(" ".repeat(padding) + JSON.stringify({ scores: posts.map(answer) }));
  }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  return Object.assign(judge, { address: `http://localhost:${server.address().port}`, close: () => server.close() });
}

const looks = "optional_host_permissions" in JSON.parse(await readFile(`${DIST}/chrome/manifest.json`, "utf8"));

async function test({ name: browser, x, popup }, newer, inbox, judge) {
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
  const until = async (what, met) => {
    for (const end = Date.now() + 20_000; Date.now() < end; await wait(50)) if (await met()) return;
    assert.fail(`20 seconds later, still not: ${what}`);
  };
  const setNewer = () => x.run((value) => { fixture.newer = value; }, newer);
  const show = async (page) => { await x.run((p) => fixture.show(p), page); return read(); };
  /** Does something, then waits until what it saved has reached every page. Some choices save nothing: those take a second. */
  const saving = async (act) => {
    await popup.run(() => {
      window.saved = new Promise((done) => {
        const heard = () => { chrome.storage.onChanged.removeListener(heard); done(); };
        chrome.storage.onChanged.addListener(heard);
        setTimeout(heard, 1000);
      });
    });
    await act();
    await popup.run(() => window.saved);
    await wait(100);
    return read();
  };
  const press = (index, button) => saving(() => x.run((i, b) => fixture.press(i, b), index, button));
  const choose = (selector) => saving(async () => {
    await popup.front();
    await popup.run((s) => { document.querySelector(s).click(); }, selector);
  });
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
    await show({ posts: feed });
    // At startup the queue is empty until the first scan has read the settings.
    await until("Dross started reading", async () => (await reports()).some((tab) => tab.waiting || tab.read));
    const [slop, fine, borderline] = await read();
    assert.deepEqual([slop.visible, slop.note, fine], [false, null, plain]);
    assert.deepEqual([borderline.visible, borderline.buttons], [false, ["Show", "Not slop"]]);
    assert.equal(await x.run(() => document.querySelector('[data-testid="cellInnerDiv"], li').offsetHeight), 0, "nothing is left behind");
    await x.picture(shot("remove"));
    await popup.front();
    await popup.run(() => location.reload());
    await wait(500);
    assert.equal(await popup.run(() => document.querySelector(".tally").innerText.replace(/\s+/g, " ")), `2 of ${newer ? 5 : 4} posts read like slop`);
    assert.match(await popup.run(() => document.querySelector("#removed").textContent), /Nobody is talking about this.*@guru · Stock phrases, .*Show/s);
    await popup.run(() => { document.querySelector("#removed").closest("details").open = true; });
    await popup.picture(shot("popup"));
    await popup.run(() => [...document.querySelectorAll("#removed button")].find((b) => b.ariaLabel === "Show the post by @guru").click());
    const [shown] = await read();
    assert.deepEqual([shown.visible, shown.buttons], [true, ["Not slop", "Allow @guru"]]);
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
    assert.deepEqual([slop.visible, slop.buttons], [false, ["Show", "Not slop"]]);
    assert.equal(borderline.visible, true);
    await x.run(() => document.body.classList.add("dark"));
    await show({ posts: again });
    await x.picture(shot("fold-dark"));
    const [shown] = await press(0, "Show");
    assert.deepEqual([shown.visible, shown.buttons], [true, ["Not slop", "Allow @guru"]]);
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
    assert.match(farmed.note, /^Reads like spam · Question bait, Far more replies than usual/);
    assert.deepEqual([asked, reached], [plain, plain]);
  });

  await step("allows an account and takes it back", async () => {
    const posts = [post(10, "guru", SLOP)];
    assert.equal((await show({ posts }))[0].visible, false);
    await choose('[name="mode"][value="label"]');
    assert.deepEqual((await press(0, "Allow @guru"))[0], plain);
    await choose('[name="mode"][value="fold"]');
    await popup.run(() => location.reload());
    await wait(500);
    assert.equal(await popup.run(() => document.querySelector("#allowed li p").textContent), "@guru");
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

  const stored = (key) => popup.run(async (k) => (await chrome.storage.local.get(k))[k] ?? null, key);
  const received = async () => inbox.marks.get(await stored("sender"));

  await step("marks a post as slop, takes it back, and asks once about sending", async () => {
    await choose('[name="mode"][value="remove"]');
    const posts = [post(50, "ana", PLAIN), post(51, "ben", "The ferry leaves at noon on weekdays."), post(4, "Me", "The kettle broke, so tea waits until Thursday.")];
    await show({ posts });
    assert.deepEqual(await x.run(() => fixture.markable()), [true, true, newer]);
    const [marked] = await saving(() => x.run(() => fixture.mark(0)));
    assert.deepEqual(marked, { visible: false, note: "You marked this as slop", buttons: ["Show", "Undo", "Send my marks", "Keep them here"] });
    assert.equal(await x.run(() => fixture.opened), 0, "a click on the button must not open the post");
    await x.picture(shot("asks"));
    assert.deepEqual((await press(0, "Keep them here"))[0].buttons, ["Show", "Undo"]);
    assert.deepEqual((await saving(() => x.run(() => fixture.mark(1))))[1].buttons, ["Show", "Undo"], "it asks once");
    assert.deepEqual((await press(1, "Undo"))[1], plain);
    assert.deepEqual((await stored("marks")), { 50: { id: "50", author: "ana", text: PLAIN, reply: false, slop: true, open: true } });
    assert.deepEqual([await stored("outbox"), await stored("sender")], [null, null], "nothing is sent without a yes");
    await x.run(() => location.reload());
    await wait(800);
    await setNewer();
    assert.deepEqual((await show({ posts })).map((p) => [p.visible, p.note]), [[false, null], [true, null], [true, null]], "later it is gone like any clear case");
  });

  await step("brings a post back for good when someone says it isn't slop", async () => {
    const posts = [post(52, "guru", SLOP), post(53, "bot", BORDERLINE)];
    await show({ posts });
    await popup.front();
    await popup.run(() => location.reload());
    await wait(500);
    await saving(() => popup.run(() => { [...document.querySelectorAll("#removed button")].find((b) => b.ariaLabel === "Mark the post by @guru as not slop").click(); }));
    assert.deepEqual((await press(1, "Not slop")).map((p) => [p.visible, p.note]), Array(2).fill([true, "You marked this as not slop"]));
    await show({ posts: [] });
    await until("it has gone over the marks", async () => Object.keys((await stored("readings"))?.all ?? {}).length === 3);
    await x.run(() => location.reload());
    await wait(800);
    await setNewer();
    assert.deepEqual(await show({ posts }), [plain, plain]);
  });

  await step("learns what kind of post someone calls slop", async () => {
    await popup.run(() => { window.confirm = () => true; });
    await choose("#forget");
    await until("it has forgotten", async () => !(await stored("taste")));
    const seen = ["Bitcoin holding 90k like it is nothing. Next stop 120.", "ETH staking yields are up again this week.", "Solana had 60M transactions yesterday, quietly.",
      "BTC and ETH both green today, alts still asleep.", "Stacked more SOL this morning while the chart looked boring."];
    const unseen = "Bitcoin dominance keeps climbing while alts bleed.", other = "Their cat sleeps in the sink whenever it rains.";
    assert.deepEqual(await show({ posts: [post(57, "d", unseen), post(58, "ben", other)] }), [plain, plain]);
    await show({ posts: seen.map((text, i) => post(540 + i, `coin${i}`, text)) });
    // It may catch the last ones by itself before they are marked.
    for (const i of seen.keys()) if ((await x.run(() => fixture.markable()))[i]) await saving(() => x.run((n) => fixture.mark(n), i));
    await until("it has learned", async () => (await stored("taste"))?.learned);
    const total = Object.keys(await stored("marks")).length;
    const [kin, left] = await show({ posts: [post(57, "d", unseen), post(58, "ben", other)] });
    assert.deepEqual([kin.visible, kin.note, left], [false, "Folded: reads like slop · Like posts you marked", plain]);
    await popup.run(() => location.reload());
    await wait(500);
    await popup.run(() => { document.querySelector("#marks-section").open = true; });
    await popup.picture(shot("popup-marks"));
    await popup.run(() => { window.confirm = () => false; });
    await choose("#forget");
    assert.equal(Object.keys(await stored("marks")).length, total, "someone who says no keeps them");
    await popup.run(() => { window.confirm = () => true; });
    await choose("#forget");
    assert.deepEqual([await stored("marks"), (await show({ posts: [post(57, "d", unseen)] }))[0]], [null, plain]);
  });

  await step("treats copies of a marked post, and others by its author, alike", async () => {
    const text = "Our little shop is open again, and the first ten people through the door get a free coffee on us today";
    await show({ posts: [post(560, "shop", text)] });
    await saving(() => x.run(() => fixture.mark(0)));
    const [copy, other] = await show({ posts: [post(561, "shop2", `${text}!`), post(562, "shop", PLAIN)] });
    assert.deepEqual([copy.visible, other], [false, plain]);
    const { removed } = (await reports())[0];
    assert.deepEqual(removed.find(({ id }) => id === "561").reasons, ["Copy of a post you marked"]);
    await choose("#forget");
  });

  await step("sends marks after a yes, and never those of locked accounts", async () => {
    const text = "The heron came back to the pond behind the school today.";
    await show({ posts: [post(500, "ana", text), post(501, "shy", "Tea at my place on Sunday, bring the board game.", { locked: true }), post(502, "ben", "New strings on the guitar, and it finally stays in tune.")] });
    await saving(() => x.run(() => fixture.mark(0)));
    await saving(() => x.run(() => fixture.mark(1)));
    await popup.front();
    await popup.click("#sharing");
    await until("the first mark arrived", async () => (await received())?.size === 1);
    const { score, ...mark } = (await received()).get("500");
    assert.deepEqual([mark, typeof score], [{ slop: true, text, reply: false }, "number"]);
    inbox.down = true;
    await saving(() => x.run(() => fixture.mark(2)));
    await saving(() => x.run(() => fixture.press(0, "Undo")));
    await wait(500);
    assert.deepEqual([...(await received()).keys()], ["500"]);
    inbox.down = false;
    await popup.run(() => chrome.runtime.sendMessage("wake"));
    await until("what failed was sent again", async () => String([...(await received()).keys()]) === "502");
    await popup.run(() => location.reload());
    await wait(500);
    assert.equal(await popup.run(() => document.querySelector("#sharing-hint").textContent), "1 mark sent. Turning this off deletes them from our server.");
    await popup.picture(shot("popup-sending"));
  });

  await step("deletes what it sent when someone stops sharing", async () => {
    const sender = await stored("sender");
    assert.ok(inbox.marks.has(sender));
    await popup.front();
    await popup.click("#sharing");
    await until("it is deleted", async () => !inbox.marks.has(sender));
    await until("nothing is left to send", async () => JSON.stringify(await stored("outbox")) === '{"forget":[],"posts":{}}' || JSON.stringify(await stored("outbox")) === '{"posts":{},"forget":[]}');
    assert.equal(await stored("sender"), null);
    await popup.run(() => { window.confirm = () => true; });
    await choose("#forget");
  });

  /** The model folds each of these, but isn't sure. All differ, because Dross decides about copies without asking. */
  const LINES = ["Small steps become big wins.", "Your future self is watching you.", "Nobody remembers the person who almost tried.",
    "Comfort is the enemy of growth.", "Protect your energy like your money.", "Winners focus on winning.", "Fear fades once you begin.",
    "Hard mornings build easy evenings.", "Learn the rules, then rewrite them.", "Kindness costs nothing and returns everything.",
    "Doubt kills more dreams than failure ever did.", "The best investment is always yourself.", "Every expert was once a beginner.",
    "Your habits decide where you end up.", "Pressure turns ordinary stones into diamonds.", "Chase skills and the salary will follow.",
    "Quiet people often have the loudest minds.", "A calm mind wins every argument.", "One honest hour beats ten busy ones.",
    "Nothing changes until you change something.", "Discipline is remembering what you want.", "Money follows those who solve problems.",
    "Work quietly and let results speak.", "Ideas are cheap, execution is priceless."];
  const [ONE, TWO, THREE, FOUR, FIVE, SIX] = LINES.slice(18);
  /** The model reads this one as fine, but isn't sure either. */
  const maybe = "Make every day count.";
  /** The model is sure of this one, so nobody has to be asked. */
  const SURE = "Say hi and gain 500 followers today. Follow everyone who likes your reply.";
  const switchJudge = async (on) => {
    await popup.front();
    await popup.click("#secondLook");
    await until(`second look is ${on}`, async () => (await stored("preferences")).secondLook === on);
    await wait(100);
    return read();
  };
  const sent = () => judge.calls.flatMap(({ posts }) => posts);
  /** The Dross people install has no second look. The copy that npm run build -- --second-look makes has one. */
  const lookStep = looks ? step : () => undefined;
  if (!looks) await step("has no second look, also not after an update from a version that had one", async () => {
    assert.equal(await popup.run(() => document.querySelector("#secondLook, #judge")), null);
    // Firefox fills in an empty list.
    assert.deepEqual(await popup.run(() => chrome.runtime.getManifest().optional_host_permissions ?? []), []);
    await popup.run(async (address) => {
      const { preferences } = await chrome.storage.local.get("preferences");
      await chrome.storage.local.set({ preferences: { ...preferences, judge: address, secondLook: true } });
    }, judge.address);
    await show({ posts: [post(810, "writer", ONE), post(811, "friend", maybe), post(812, "other", LINES[0])] });
    await wait(500);
    assert.deepEqual(sent(), []);
    assert.match((await read())[0].note, /Overall pattern/);
    await show({ posts: [] });
  });
  await lookStep("a second look needs its own yes and a valid address", async () => {
    await show({ posts: [post(810, "writer", ONE)] });
    assert.equal((await stored("preferences")).secondLook, false);
    const address = (value) => popup.run((v) => {
      const field = document.querySelector("#judge");
      field.value = v;
      field.dispatchEvent(new Event("input"));
      return document.querySelector("#secondLook").disabled;
    }, value);
    for (const bad of ["", "http://example.org", "https://x.com", "https://user@example.org"]) assert.ok(await address(bad));
    assert.equal(await address(judge.address), false);
    await wait(300);
    assert.deepEqual(sent(), []);
    await show({ posts: [] });
    await switchJudge(true);
    assert.equal((await stored("preferences")).sharing, false);
  });

  if (newer) await lookStep("nothing goes while Dross can't tell which posts are yours", async () => {
    await show({ posts: [post(812, "someone", TWO)] });
    await wait(300);
    assert.deepEqual(sent(), []);
    // From here on, the page says whose it is the way the older site does. Nobody has seen how the newer one says it.
    await x.run(() => { fixture.named = true; });
  });

  await lookStep("only unsure public posts go, with public context and no identifiers", async () => {
    await show({ tab: 1, posts: [post(811, "hidden", TWO)] });
    await choose('[name="elsewhere"]');
    await show({ path: "/messages/99", posts: [post(813, "private", THREE)] });
    await choose('[name="elsewhere"]');
    await saving(() => popup.run(() => chrome.runtime.sendMessage({ change: { allow: "trusted" } })));
    const old = ["The bakery on our corner closed after thirty years.", "My train was late again because of a signal failure near Leeds.",
      "Finally got the garage door to open without the screaming noise.", "Our cat has learned to open the fridge, so we bought a lock.",
      "The library moved its opening hours to ten on Saturdays.", "Picked four kilos of plums from the tree behind the shed."]
      .map((text, i) => post(820 + i, "writer", text));
    await show({ posts: [...old, post(826, "shy", "Our upstairs neighbour is learning the trumpet, one note a week."), post(827, "shy", "Secret earlier text", { locked: true }), post(840, "writer", FINE),
      post(841, "trusted", TWO), post(842, "unknown", THREE, { unknown: true }), post(843, "private", FOUR, { locked: true }),
      post(844, "certain", SURE), post(845, "Me", FIVE), ...[846, 847, 848].map((id) => post(id, "copy" + id, SIX))] });
    await wait(300);
    assert.deepEqual(sent(), []);
    judge.answer = ({ text }) => text === maybe ? 1 : 0;
    const posts = [post(830, "Writer", LINES[0] + " @neverSend https://t.co/a1B2 mobile.x.com/neverSend/status/1", { quote: "Secret quote", quoteAuthor: "hush", quoteLocked: true, picture: true }),
      post(831, "friend", maybe, { quote: "An open quote on netflix.com/title/7. See...x.com/neverSend https://x.com:443/neverSend x.com?u=neverSend", quoteAuthor: "quoted" }),
      // Dross saw this account locked, so nothing it remembered of it may go along.
      post(832, "shy", LINES[17])];
    await show({ path: "/topic/status/800", posts });
    await until("the second look labels a visible post", async () => (await read())[1].note?.includes("second look"));
    const [restored, labelled] = await read();
    assert.deepEqual(restored, plain);
    assert.ok(labelled.visible);
    assert.deepEqual(sent().sort((a, b) => a.text.localeCompare(b.text)), [
      { text: LINES[17] },
      { text: maybe, quoted: "An open quote on netflix.com/title/7. See..." },
      { text: LINES[0] + " @someone", earlier: old.slice(1).reverse().map((p) => p.text), pictures: 1 },
    ]);
    for (const { method, url, headers } of judge.calls) {
      assert.deepEqual([method, url, headers.cookie, headers.referer], ["POST", "/v1/score", undefined, undefined]);
    }
    // Of a long post the judge gets the start, and no character in halves.
    await show({ posts: [post(833, "lengthy", LINES[16], { more: true, whole: `${LINES[16]} ${"🔥".repeat(3000)}` })] });
    await until("the long post goes too", async () => sent().length === 4);
    const long = sent()[3].text;
    assert.ok(long.startsWith(`${LINES[16]} 🔥🔥`) && long.length > 1990 && long.length <= 2000 && long.endsWith("🔥"));
    judge.calls.pop();
    await show({ path: "/topic/status/800", posts });
    await press(1, "Not slop");
    assert.equal((await read())[1].note, "You marked this as not slop");
    await show({ posts: [post(831, "friend", maybe, { picture: true })] });
    await wait(300);
    assert.equal(sent().length, 3);    await show({ posts: [] });
    await choose("#forget");
    await saving(() => popup.run(() => chrome.runtime.sendMessage({ change: { disallow: "trusted" } })));
  });

  await lookStep("hides off screen, explains why and lets the person bring it back", async () => {
    judge.answer = () => 1;
    const posts = [...Array.from({ length: 20 }, (_, i) => post(850 + i, "plain", PLAIN)), post(870, "away", LINES[1])];
    await show({ posts });
    await until("it removes the last post", async () => !(await read()).at(-1).visible);
    const removed = (await reports()).flatMap((tab) => tab.removed).find((item) => item.id === "870");
    assert.match(removed.reasons[0], /second look/);
    await popup.run(async () => {
      for (const tab of await chrome.tabs.query({})) await chrome.tabs.sendMessage(tab.id, { show: "870" }).catch(() => undefined);
    });
    assert.equal((await read()).at(-1).visible, true);
    // A score of 0.52 lies between the two cut-offs of this mode: likely, but not sure.
    judge.answer = () => 0.52;
    await show({ posts: [...posts.slice(0, 20), post(871, "nearby", LINES[2])] });
    await until("it folds a likely one", async () => /second look/.test((await read()).at(-1).note));
    const likely = (await read()).at(-1);
    assert.deepEqual([likely.visible, likely.buttons], [false, ["Show", "Not slop"]]);
    // On the screen, a folded line stays a line, however sure the answer is.
    judge.answer = () => 1;
    judge.delay = 300;
    await show({ posts: [post(872, "reading", LINES[3])] });
    await until("the answer changes the reason", async () => /second look/.test((await read())[0].note));
    judge.delay = 0;
    assert.deepEqual((await read())[0].buttons, ["Show", "Not slop"]);
    await show({ posts: [] });
    assert.equal(judge.calls.at(-1).headers.cookie, undefined);
    await switchJudge(false);
  });

  await lookStep("batches at most 16, and remembers an answer only for the same context", async () => {
    const before = judge.calls.length;
    judge.answer = () => 0;
    await switchJudge(true);
    const posts = Array.from({ length: 18 }, (_, i) => post(910 + i, "reader" + i, LINES[i], {
      quoteAuthor: "reporter", quote: "The train was late by " + i + " minutes.",
    }));
    await show({ posts });
    await until("each quote got an answer", async () => (await read()).every((p) => p.visible));
    const groups = judge.calls.slice(before).map(({ posts }) => posts.length);
    assert.equal(groups.reduce((sum, n) => sum + n, 0), 18);
    assert.ok(groups.every((n) => n <= 16) && groups.some((n) => n > 1));
    await show({ posts: [posts[0], { ...posts[1], quote: "A different quote." }] });
    await until("only the changed quote needed another look", async () => (await read()).every((p) => p.visible));
    assert.deepEqual(judge.calls.slice(before + groups.length).flatMap(({ posts }) => posts), [
      { text: LINES[1], quoted: "A different quote." },
    ]);
    await switchJudge(false);
    await show({ posts: [] });
  });

  await lookStep("an answer holds while the author's older posts load, and when several of theirs are slop", async () => {
    judge.answer = () => 0;
    await switchJudge(true);
    await show({ posts: [post(935, "steady", LINES[12])] });
    await until("it is cleared", async () => (await read())[0].visible);
    const before = sent().length;
    judge.delay = 1000;
    await x.run((older) => fixture.add(older), post(934, "steady", "The bakery on our corner closed after thirty years."));
    await until("it asks again with the older post", () => sent().length > before);
    assert.deepEqual((await read())[0], plain);
    judge.delay = 0;
    judge.answer = () => 1;
    await show({ posts: [4, 5, 6, 7].map((i) => post(940 + i, "often", LINES[i])) });
    await until("all four are marked", async () => (await read()).every((p) => /second look/.test(p.note)));
    for (let i = 0; i < 4; i++) {
      await x.run((more) => fixture.add(more), post(950 + i, "passer" + i, `${FINE} ${i}`));
      await wait(100);
      assert.ok((await read()).slice(0, 4).every((p) => /second look/.test(p.note)), `still marked after change ${i + 1}`);
    }
    await switchJudge(false);
    await show({ posts: [] });
  });

  for (const [i, problem] of ["slow", "busy", "nonsense", "endless"].entries()) await lookStep(`a ${problem} judge leaves the local verdict`, async () => {
    judge.delay = problem === "slow" ? 4600 : 0;
    judge.status = problem === "busy" ? 503 : 200;
    judge.padding = problem === "endless" ? 5_000_000 : 0;
    judge.answer = () => problem === "nonsense" ? 1.1 : 0;
    const before = sent().length;
    await switchJudge(true);
    await show({ posts: [post(880 + i, "patient" + i, LINES[8 + i])] });
    await until("the judge was asked", () => sent().length > before);
    await wait(judge.delay + 250);
    assert.match((await read())[0].note, /Overall pattern/);
    if (problem === "busy") {
      await show({ posts: [post(889, "another", "Choose progress over perfect plans.")] });
      await wait(200);
      assert.equal(sent().length, before + 1, "it backs off");
    }
    await switchJudge(false);
    await show({ posts: [] });
  });

  await lookStep("switching off drops the queue and ignores an answer on its way", async () => {
    judge.delay = 1600;
    judge.answer = () => 0;
    const before = sent().length;
    await switchJudge(true);
    const first = post(891, "first", ONE);
    await show({ posts: [first] });
    await until("the first question arrived", () => sent().length > before);
    await show({ posts: [first, post(892, "next", "Dream big and start tiny.")] });
    await switchJudge(false);
    await wait(1700);
    assert.equal(sent().length, before + 1);
    assert.match((await read())[0].note, /Overall pattern/);
  });

  // Only Firefox can grant and revoke an optional host permission in our headless tests.
  if (looks && browser === "Firefox") await step("the browser can take permission back", async () => {
    const granted = () => popup.run(() => chrome.permissions.contains({ origins: ["http://localhost/*"] }));
    await until("turning it off gave the permission back", async () => !await granted());
    await show({ posts: [] });
    await switchJudge(true);
    assert.ok(await granted());
    await popup.run(() => chrome.permissions.remove({ origins: ["http://localhost/*"] }));
    await until("the switch is off", async () => !(await stored("preferences")).secondLook);
  });

  await step("keeps marks and settings from before 0.6.0", async () => {
    const old = { id: "59", text: PLAIN, reply: false, slop: true };
    await popup.run(async (example) => {
      const { preferences } = await chrome.storage.local.get("preferences");
      window.before = preferences;
      await chrome.storage.local.set({ preferences: { mode: "off", level: 2, collecting: true, allowed: ["ana"] }, examples: { 59: example } });
    }, old);
    await popup.run(() => location.reload());
    await wait(500);
    assert.deepEqual(await popup.run(() => [document.querySelector("#on").checked, document.querySelector("#allowed li p").textContent]), [false, "@ana"]);
    await popup.run(() => chrome.storage.local.remove("examples"));
    await choose("#on");
    await saving(() => popup.run(() => chrome.runtime.sendMessage({ change: { disallow: "ana" } })));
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

  await step("reads the whole of a post that X cut short", async () => {
    const whole = `${FINE}\n\n${SLOP} https://t.co/a1B2c3`;
    const [slop, other, missing, translated] = await show({ posts: [post(75, "long", FINE, { more: true, whole }),
      post(76, "long2", "Our neighbour lent us a ladder and we finally cleared the gutters.", { more: true, whole, held: "999" }), post(77, "long3", "The bus was late and it rained the whole way home.", { more: true }),
      post(79, "long4", "My grandmother still bakes bread every Sunday morning.", { more: true, whole })] });
    assert.equal(slop.visible, false);
    assert.deepEqual([other, missing, translated], [plain, plain, plain], "another post's text, none, or one in another language changes nothing");
    const [removed] = (await reports()).flatMap((tab) => tab.removed).filter(({ id }) => id === "75");
    assert.equal(removed.text, `${FINE}\n\n${SLOP}`.slice(0, 200));
    // "Show more" puts the rest on the page. The post still reads the same.
    assert.equal((await show({ posts: [post(75, "long", whole)] }))[0].visible, false);
    // A post that isn't cut has nothing to look up.
    assert.deepEqual(await show({ posts: [post(78, "short", "The library stays open until nine on Thursdays now.", { whole })] }), [plain]);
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
    const all = await choose("#on");
    assert.ok(all.every((p) => p.visible && !p.note), "Off brings all of them back");
    await choose("#on");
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
    assert.deepEqual(new Set((await choose("#on")).map((p) => p.visible && p.note)), new Set([null]));
  });

  await step("brings back what an older copy left hidden", async () => {
    await choose("#on");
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
    const [quiet] = await show({ posts: [post(95, "farm", "What are you building this weekend?", { replies: "19", likes: "12" })] });
    assert.deepEqual(quiet, plain);
    await x.run(() => {
      let node = fixture.articles()[0].querySelector('[data-testid="reply"], [data-engagement-action="reply"]');
      while (node.firstChild) node = node.firstChild;
      node.nodeValue = "258";
    });
    assert.equal((await read())[0].visible, false);
  });

  await step("reads what is on the screen first", async () => {
    await choose('[name="mode"][value="fold"]');
    await x.front();
    await x.run((page) => { fixture.show(page); scrollTo(0, document.documentElement.scrollHeight); },
      { posts: Array.from({ length: 80 }, (_, i) => post(6000 + i, `s${i}`, `${SLOP} ${"word ".repeat(40)}${i}`)) });
    let folded = [];
    for (const end = Date.now() + 20_000; !folded.length && Date.now() < end; await wait(20))
      folded = (await x.run(() => fixture.read())).flatMap((p, i) => (p.visible ? [] : [i]));
    assert.ok(folded.length && folded[0] > 40, `the first posts it folded were ${folded}`);
    await read();
    await x.run(() => scrollTo(0, 0));
    await choose('[name="mode"][value="remove"]');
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
const browsers = [openChromium, openFirefox].filter((open) => !process.env.ONLY || open.name === process.env.ONLY);
const results = await Promise.allSettled(browsers.flatMap((open) => ["older", "newer"].filter((site) => (process.env.SITE ?? site) === site).map(async (site) => {
  // Each run deliberately takes its inbox offline. Isolate that outage
  // from simultaneous runs, just as the CI matrix does.
  const server = await serve(), judge = await fakeJudge();
  try {
    const browser = await open(server.port);
    try { await test(browser, site === "newer", server.inbox, judge); } finally { await browser.close(); }
  } finally { server.close(); judge.close(); }
})));
for (const result of results) if (result.status === "rejected") { console.log("FAIL", result.reason); process.exitCode = 1; }
process.exit();
