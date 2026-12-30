// Checks the website the way a newcomer uses it: press Download, add the file, open X. Dross must work with no setup.
// Run `npm run build` and `npm run site` first.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { chromium } from "playwright";
import { serve } from "./server.mjs";

const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".zip": "application/zip" };
/** Cloudflare serves /privacy from privacy.html. */
const fileOf = (path) => join("dist/site", path === "/" ? "index.html" : extname(path) ? path : `${path}.html`);
const policy = (await readFile("site/_headers", "utf8")).match(/Content-Security-Policy: (.+)/)[1];
// A request can only pick one of these files.
const files = new Set(readdirSync("dist/site", { recursive: true, withFileTypes: true }).filter((file) => file.isFile()).map((file) => join(file.parentPath, file.name)));
const site = createServer(async (request, response) => {
  const asked = fileOf(new URL(request.url, "http://site").pathname), file = [...files].find((one) => one === asked);
  if (!file) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": TYPES[extname(file)], "content-security-policy": policy }).end(await readFile(file));
}).listen(0, "127.0.0.1");
await new Promise((done) => site.once("listening", done));
const address = `http://127.0.0.1:${site.address().port}`;
const folder = await mkdtemp(join(tmpdir(), "dross-site-"));
const x = await serve();
const browser = await chromium.launch();

async function open(path, options = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options })).newPage();
  const errors = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(address + path);
  return { page, errors };
}

for (const path of ["/", "/privacy"]) {
  for (const width of [1440, 360]) {
    const { page, errors } = await open(path, { viewport: { width, height: 800 } });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} is too wide at ${width}`);
    assert.doesNotMatch(await page.content(), /\{\{/, `${path} has an empty place`);
    for (const link of await page.locator("a[href^='/'], a[href^='#']").evaluateAll((all) => all.map((a) => a.getAttribute("href")))) {
      const [file, part] = link.split("#");
      assert.ok(existsSync(fileOf(file || path)), `${path} links to ${link}`);
      if (part) assert.match(await readFile(fileOf(file || path), "utf8"), new RegExp(`id="${part}"`), `${path} links to ${link}`);
    }
    assert.deepEqual(errors, [], path);
  }
}

const agent = "Mozilla/5.0 (X11; Linux x86_64; rv:148.0) Gecko/20100101 Firefox/148.0";
const firefox = (await open("/", { userAgent: agent })).page;
assert.equal(await firefox.locator("#get a").first().innerText(), "Download for Firefox", "the visitor's own browser comes first");
await firefox.getByRole("link", { name: "Download for Firefox" }).click();
await firefox.getByText("Load Temporary Add-on").waitFor();
const phone = (await open("/", { userAgent: "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/148.0 Mobile Safari/537.36" })).page;
assert.deepEqual(await phone.locator("#get a:visible").allInnerTexts(), ["Copy the link for your computer"]);

const { page } = await open("/", { reducedMotion: "reduce" });
assert.equal(await page.getByRole("heading", { level: 1 }).innerText().then((text) => text.replace(/\s+/g, " ")), "No Slop in your X feed");
assert.deepEqual(await page.locator(".links a").evaluateAll((all) => all.map((a) => a.href)), ["https://www.conifer.build/", "https://x.com/coniferbuild",
  "https://github.com/Conifer-Development/dross", "https://huggingface.co/charlesv11/dross-judge"]);
assert.equal(await page.getByText("Developer mode").isVisible(), false, "the steps wait for the download");
const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download for Chrome" }).click()]);
await page.getByText("Developer mode").waitFor();
assert.equal(download.suggestedFilename(), "dross-chrome.zip");
await download.saveAs(join(folder, "dross-chrome.zip"));
await mkdir(join(folder, "dross"));
execFileSync("unzip", ["-q", join(folder, "dross-chrome.zip"), "-d", join(folder, "dross")]);
await browser.close();

const context = await chromium.launchPersistentContext("", {
  channel: "chromium", headless: true, ignoreHTTPSErrors: true, ignoreDefaultArgs: ["--headless", "--headless=old"],
  args: ["--headless=new", `--disable-extensions-except=${join(folder, "dross")}`, `--load-extension=${join(folder, "dross")}`,
    "--ignore-certificate-errors", `--host-resolver-rules=MAP x.com 127.0.0.1:${x.port}`],
});
const feed = await context.newPage();
await feed.goto("https://x.com/home");
await feed.evaluate(() => fixture.show({ posts: [
  { id: "1", author: "gavin", text: "Most people use AI wrong.\n\nHere are 7 prompts that will replace your entire team.\n\nBookmark this before it’s gone. 🧵" },
  { id: "2", author: "take", text: "Unpopular opinion: remote work is better than office work." },
  { id: "3", author: "jo", text: "The ferry was cancelled so we walked the long way round the harbour. Saw two seals and a man selling exactly one chair." },
] }));
await feed.waitForFunction(() => { const [slop, unsure] = fixture.read(); return !slop.visible && unsure.note; }, undefined, { timeout: 15_000 });
const [slop, unsure, good] = await feed.evaluate(() => fixture.read());
assert.deepEqual([slop.visible, unsure.note, good.visible, good.note ?? ""], [false, "Folded: reads like slop · Hook opener, Overall pattern", true, ""]);
// The id stays the same for every version, so a newer file replaces the old one and keeps the person's marks.
const [worker] = context.serviceWorkers();
assert.equal(new URL(worker.url()).host, "jhikadccckflodjnihjpbldmninehcdl");
await context.close();
await rm(folder, { recursive: true });
site.close(); x.close();
console.log("The site works, and its download cleans a feed with no setup.");
