// Installs Dross with install.sh in the browser named by BROWSER, lets the browser update it from a local copy of the
// releases page, and removes it again.
// It changes system folders, so it only runs where DROSS_SYSTEM_TEST=1 is set, such as a sandbox. Needs root through sudo,
// a display such as Xvfb, and Google Chrome or Chromium. Check the browser is what it says: some sandboxes ship Chromium
// under Chrome's name, and the two read different folders. Run `npm run build` and `npm run pack` first.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { createServer } from "node:http";
import { serve } from "./server.mjs";

if (process.env.DROSS_SYSTEM_TEST !== "1") throw new Error("This changes system folders. Set DROSS_SYSTEM_TEST=1 in a sandbox.");

const SLOP = "Nobody is talking about this.\n\nAI is a game changer.\n\nLet that sink in.\n\nBookmark this and follow me for more.";
const posts = [{ id: "1", author: "guru", text: SLOP }, { id: "2", author: "ana", text: "The bridge is closed until Monday." }];
const command = process.env.BROWSER ?? "google-chrome-stable";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const install = (...args) => execFileSync("sudo", ["sh", "dist/linux/install.sh", ...args], { encoding: "utf8" });
/** What the installer put in the system folders, with the sum of each file. */
const placed = () => execFileSync("sh", ["-c", "grep -lF /usr/share/dross /usr/share/google-chrome/extensions/* /usr/share/chromium/extensions/* 2>/dev/null | xargs -r sha256sum; find /usr/share/dross -type f -exec sha256sum {} + 2>/dev/null || true"], { encoding: "utf8" });
const id = (await readdir("dist/linux")).find((f) => f.endsWith(".json")).replace(".json", "");
const server = await serve();
const releases = await serveReleases();
const profile = await mkdtemp(join(tmpdir(), "dross-"));

/**
 * Starts Chrome the way a person does, with no switches about extensions, and checks which version of Dross runs, if any.
 * Give `before` when `expected` is an update to fetch. Returns whether the browser switched to it without a restart.
 */
async function start(expected, before) {
  const child = spawn(command, [`--user-data-dir=${profile}`, "--remote-debugging-port=9333", "--no-first-run", "--no-sandbox",
    "--ignore-certificate-errors", `--host-resolver-rules=MAP x.com 127.0.0.1:${server.port}`, "https://x.com/home"], { stdio: "ignore" });
  let browser;
  // A first start can be slow on a shared machine.
  for (let i = 0; !browser && i < 160; i++) { await wait(250); browser = await chromium.connectOverCDP("http://127.0.0.1:9333").catch(() => undefined); }
  if (!browser) {
    child.kill();
    throw new Error(`${command} didn't start within 40 seconds`);
  }
  try {
    const context = browser.contexts()[0];
    let page;
    for (let i = 0; !page && i < 40; i++) { page = context.pages().find((p) => p.url().startsWith("https://x.com")); if (!page) await wait(250); }
    await page.waitForFunction(() => globalThis.fixture);
    await page.evaluate((p) => fixture.show(p), { posts });
    // Chrome checks for updates every few hours. This asks it to check now.
    if (before) await requestUpdate(context);
    // Chrome unpacks an extension after the page has opened, and Dross then starts in it without a reload.
    let state;
    // It switches to an update once the extension is idle. Looking opens one of its pages, so look seldom.
    for (let i = 0; i < (before ? 3 : 16); i++) {
      await wait(before ? 4000 : 500);
      const [slop, fine] = await page.evaluate(() => fixture.read());
      state = { removed: !slop.visible, fine: fine.visible, version: await installed(context) };
      // Nothing should turn up later either, so checking for no Dross waits 4 seconds.
      if (expected && state.removed && state.version === expected) break;
      if (!expected && i === 7) break;
    }
    // Some builds wait for the next start. Dross must keep working until then.
    const waits = before !== undefined && state.version === before;
    assert.deepEqual(state, { removed: !!expected, fine: true, version: waits ? before : expected });
    return !waits;
  } finally {
    const closed = new Promise((done) => child.once("exit", done));
    await (await browser.newBrowserCDPSession()).send("Browser.close").catch(() => undefined);
    await Promise.race([closed, wait(5000).then(() => child.kill())]);
    await wait(500);
  }
}

async function requestUpdate(context) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${id}/popup.html`);
  const { status } = await page.evaluate(() => chrome.runtime.requestUpdateCheck());
  assert.equal(status, "update_available");
  await page.close().catch(() => undefined);
}

/** Stands in for the releases page on GitHub. */
async function serveReleases() {
  const files = new Map();
  const web = createServer((request, response) => {
    // Chrome adds its own query to the address.
    const file = files.get(request.url.split("?")[0]);
    response.writeHead(file ? 200 : 404).end(file);
  }).listen(0, "127.0.0.1");
  await new Promise((done) => web.once("listening", done));
  const address = `http://127.0.0.1:${web.address().port}/releases`;
  const pack = async (version) => {
    const manifest = await readFile("dist/chrome/manifest.json", "utf8");
    await writeFile("dist/chrome/manifest.json", JSON.stringify({ ...JSON.parse(manifest), version }));
    try { execFileSync("node", ["tools/pack.mjs"], { env: { ...process.env, DROSS_RELEASES: address } }); }
    finally { await writeFile("dist/chrome/manifest.json", manifest); }
  };
  return {
    pack,
    publish: async (version) => {
      await pack(version);
      files.set("/releases/latest/download/updates.xml", await readFile("dist/linux/updates.xml"));
      files.set(`/releases/download/v${version}/dross.crx`, await readFile("dist/linux/dross.crx"));
    },
    close: () => web.close(),
  };
}

/** The version Chrome has switched on, or null. */
async function installed(context) {
  const page = await context.newPage();
  try {
    await page.goto(`chrome-extension://${id}/manifest.json`);
    return JSON.parse(await page.evaluate(() => document.body.innerText)).version;
  } catch { return null; } finally { await page.close(); }
}

const { version } = JSON.parse(await readFile("dist/chrome/manifest.json", "utf8"));
try {
  await start(null);
  console.log(`Before: ${execFileSync(command, ["--version"], { encoding: "utf8" }).trim()} has no Dross`);

  await releases.pack(version);
  console.log(install().trim());
  await start(version);
  console.log(`Install: Dross ${version} runs with no clicks, in a tab that was already open`);

  // A download that broke off must not touch the working copy.
  const before = placed();
  assert.equal(before.trim().split("\n").length, before.includes("/usr/share/chromium/") && before.includes("/usr/share/google-chrome/") ? 3 : 2);
  for (const damage of ["rm *.json", "truncate -s 1000000 dross.crx", "sed -i s/external_crx/external/ *.json"]) {
    const broken = await mkdtemp(join(tmpdir(), "dross-broken-"));
    execFileSync("cp", ["-r", "dist/linux/.", broken]);
    execFileSync("sh", ["-c", damage], { cwd: broken });
    assert.throws(() => execFileSync("sudo", ["sh", join(broken, "install.sh")], { stdio: "pipe" }), /not a complete Dross package/, damage);
    assert.equal(placed(), before, damage);
  }
  console.log("Broken packages: refused, and the installed copy stayed as it was");

  // The same build with a higher version number stands in for the next release. The system folders keep the old one.
  const next = `${version}.1`;
  await releases.publish(next);
  const now = await start(next, version);
  console.log(`Update: Chrome fetched ${next} by itself${now ? ", and the open tab moved to it" : " and holds it for the next start"}`);
  await start(next);
  console.log(`Restart: Chrome runs ${next}, though the installer's copy is older`);

  console.log(install("--remove").trim());
  await start(null);
  assert.equal(placed(), "");
  console.log("Remove: Dross is gone from the browser and from the system folders");
} finally {
  install("--remove");
  execFileSync("node", ["tools/pack.mjs"]);
  server.close();
  releases.close();
}
