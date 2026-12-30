// Draws the README's pictures in assets/readme: the banner, the popup and the graphs, for light and dark pages.
// Run npm run build and npm run site first, then npm run pictures. The graphs' numbers are in docs/MEASUREMENTS.md.
import { mkdir, mkdtemp, readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";
import { serve } from "../tests/server.mjs";

const out = "assets/readme";
const LOOKS = {
  light: { ink: "#082433", soft: "#47616f", line: "#dbe6ec", edge: "#d0d7de", point: "#0088c2", rest: "#8b979e" },
  dark: { ink: "#f5f3ef", soft: "#a9aaa9", line: "#262b30", edge: "#30363d", point: "#3bbbee", rest: "#8b8f92" },
};
await mkdir(out, { recursive: true });
const font = `@font-face{font-family:Inter;src:url(data:font/woff2;base64,${await readFile("assets/inter-tight.woff2", "base64")});font-weight:100 900}`;

/** Fine posts marked by mistake, slop found on the device, slop found by the large models. All in percent. */
const CURVE = [[0.5, 26.5, 71], [1, 35.1, 82.9], [2, 56.3, 88.9], [3, 65.4, 91.8], [5, 79.2, 96], [10, 88.1, 98.7]];
const GRAPHS = {
  "second-look": { names: ["On your device", "With a second look"], rows: [["Slop marked", 83, 85], ["Slop removed", 57, 75], ["Fine posts marked", 6.4, 1.9], ["Fine posts removed", 2.1, 0.8]] },
  mistakes: { names: ["Model on your device", "Two large models"], curve: CURVE },
  "long-posts": {
    names: ["Cut, as X shows them", "Whole"],
    rows: [["On your device: slop marked", 80, 94], ["On your device: slop removed", 46, 74], ["On your device: fine marked", 49, 61],
      ["Large models: slop marked", 81, 98], ["Large models: slop removed", 64, 83], ["Large models: fine marked", 26, 26], ["Large models: fine removed", 14, 8]],
  },
};
const WIDE = 860, LEFT = 230;

function bars({ rows }, look) {
  const long = (value) => (WIDE - LEFT - 60) * value / 100;
  const bar = (value, y, color) => `<path d="M${LEFT} ${y}h${long(value) - 4}q4 0 4 4v8q0 4-4 4H${LEFT}z" fill="${color}"/><text x="${LEFT + long(value) + 9}" y="${y + 13}" fill="${look.ink}">${value}%</text>`;
  return { height: rows.length * 58 - 10, body: rows.map(([name, before, after], n) => `<text x="0" y="${n * 58 + 26}" fill="${look.ink}">${name}</text>${bar(before, n * 58, look.rest)}${bar(after, n * 58 + 22, look.point)}`).join("") };
}
function curve({ curve: points }, look) {
  const x = (value) => 46 + (WIDE - 70) * value / 10, y = (value) => 10 + 270 * (1 - value / 100);
  const across = [0, 25, 50, 75, 100].map((v) => `<path d="M46 ${y(v)}H${WIDE - 24}" stroke="${look.line}"/><text x="36" y="${y(v) + 5}" text-anchor="end" fill="${look.soft}">${v}%</text>`).join("");
  const under = [0, 2, 4, 6, 8, 10].map((v) => `<text x="${x(v)}" y="304" text-anchor="middle" fill="${look.soft}">${v}%</text>`).join("");
  const line = (k, color) => `<polyline points="${points.map((p) => `${x(p[0])},${y(p[k])}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>${points.map((p) => `<circle cx="${x(p[0])}" cy="${y(p[k])}" r="5" fill="${color}"/>`).join("")}`;
  const [, small, large] = points.find(([share]) => share === 2);
  const says = (value) => `<text x="${x(2) + 10}" y="${y(value) + 22}" fill="${look.ink}" font-weight="500">${Math.round(value)}%</text>`;
  return { height: 332, body: `${across}${under}<text x="${(46 + WIDE - 24) / 2}" y="328" text-anchor="middle" fill="${look.soft}">fine posts marked by mistake</text>${line(1, look.rest)}${line(2, look.point)}${says(small)}${says(large)}` };
}
function graph(kind, look) {
  const { height, body } = kind.curve ? curve(kind, look) : bars(kind, look), [before, after] = kind.names;
  const key = (name, color) => `<span><i style="background:${color}"></i>${name}</span>`;
  return `<style>${font}*{margin:0}body{width:${WIDE}px;padding:4px 0;font:16px Inter;color:${look.ink}}p{display:flex;gap:26px;margin-bottom:22px}span{display:flex;align-items:center;gap:9px}i{width:12px;height:12px;border-radius:3px}svg{display:block;overflow:visible}</style><p>${key(before, look.rest)}${key(after, look.point)}</p><svg width="${WIDE}" height="${height}">${body}</svg>`;
}

async function graphs(browser) {
  for (const [name, look] of Object.entries(LOOKS)) {
    const page = await browser.newPage({ viewport: { width: WIDE, height: 100 }, deviceScaleFactor: 2 });
    for (const [file, kind] of Object.entries(GRAPHS)) {
      await page.setContent(graph(kind, look));
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${out}/${file}-${name}.png`, fullPage: true, omitBackground: true });
    }
  }
}

/** The website's opening, set a little lower and wider. */
async function banner(browser) {
  const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
  const css = `.actions,.links,.pause{display:none!important}.wide{width:1152px!important}.top>div{height:auto!important;padding-top:44px}.lockup{font-size:32px!important}.lockup img{width:42px!important;height:42px!important}.lockup i{height:30px!important}
    .first{min-height:0!important;height:540px;padding:10px 0!important;grid-template-columns:55fr 45fr!important;gap:0!important}.pitch{align-self:end!important;padding:0 0 134px!important}h1 i{font-size:56px!important}h1 b{font-size:132px!important}h1 span{font-size:38px!important;margin-top:.5em!important}`;
  // Read beforehand, so that a request can only pick one of these files.
  const files = new Map();
  for (const name of await readdir("dist/site")) if (types[extname(name)]) files.set(`/${name}`, { type: types[extname(name)], body: await readFile(join("dist/site", name)) });
  files.set("/", files.get("/index.html"));
  files.get("/style.css").body += css;
  const site = createServer((request, response) => {
    const file = files.get(request.url);
    response.writeHead(file ? 200 : 404, { "content-type": file?.type ?? "text/plain" }).end(file?.body);
  }).listen(0, "127.0.0.1");
  await new Promise((done) => site.once("listening", done));
  const page = await browser.newPage({ viewport: { width: 1280, height: 540 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await page.goto(`http://127.0.0.1:${site.address().port}/`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${out}/banner.png` });
  site.close();
}

/** The popup after a short feed. We made up its posts. */
async function popup(browser) {
  const x = await serve(), folder = resolve("dist/chrome");
  const context = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), "dross-pictures-")), {
    channel: "chromium", headless: true, ignoreHTTPSErrors: true, deviceScaleFactor: 2, viewport: { width: 420, height: 466 },
    args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`, "--ignore-certificate-errors", `--host-resolver-rules=MAP x.com 127.0.0.1:${x.port}`],
  });
  const feed = await context.newPage();
  await feed.goto("https://x.com/home");
  await feed.evaluate((posts) => fixture.show({ posts }), [
    ["jo", "The ferry was cancelled so we walked the long way round the harbour."], ["ines", "I trained a small model on 6,000 bird calls from my garden."],
    ["maren", "Finally found why the upstairs radiator never got warm. The valve was painted shut."], ["priya", "Does anyone have a copy of the 1986 edition with the blue cover?"],
    ["sam", "We planted tomatoes along the south wall and the cat has already dug up two."], ["tomasz", "Our nightly import went from 40 minutes to 6. One index was missing."],
    ["gavin", "Most people use AI wrong.\n\nHere are 7 prompts that will replace your entire team.\n\nBookmark this before it’s gone. 🧵"],
    ["risedaily", "Consistency beats talent.\n\nDiscipline beats motivation.\n\nRead that again."], ["dailytakes", "Unpopular opinion: remote work is better than office work."],
  ].map(([author, text], n) => ({ id: String(n + 1), author, text })));
  await feed.waitForFunction(() => fixture.read().at(-1).note);
  await feed.waitForTimeout(1000); // until the tally is saved
  const [worker] = context.serviceWorkers(), page = await context.newPage();
  for (const [name, look] of Object.entries(LOOKS)) {
    await page.emulateMedia({ colorScheme: name });
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
    await page.getByText("of 9 posts").waitFor();
    await page.locator("#removed-section").evaluate((section) => { section.open = true; });
    const picture = (await page.screenshot({ animations: "disabled" })).toString("base64"), frame = await browser.newPage({ viewport: { width: 422, height: 468 }, deviceScaleFactor: 2 });
    await frame.setContent(`<style>*{margin:0}img{display:block;width:420px;border:1px solid ${look.edge};border-radius:16px}</style><img src="data:image/png;base64,${picture}">`);
    await frame.screenshot({ path: `${out}/popup-${name}.png`, omitBackground: true });
  }
  await context.close();
  x.close();
}

const browser = await chromium.launch();
await Promise.all([graphs(browser), banner(browser), popup(browser)]);
await browser.close();
console.log(`Drew the README's pictures in ${out}`);
