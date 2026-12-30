// Opens Chromium and Firefox with Dross installed. Both return the same few calls, so one set of tests covers both.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { download } from "geckodriver";
import { Builder, By } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

/**
 * @typedef {object} Tab
 * @property {(run: Function, ...args: unknown[]) => Promise<any>} run Runs a function in the page.
 * @property {(file: string) => Promise<void>} picture
 * @property {() => Promise<void>} front
 * @property {(selector: string) => Promise<void>} click Clicks as a person does, which some questions to the browser need.
 */

/** Another build to test, such as dist/second-look. */
export const DIST = process.env.DIST ?? "dist";

export async function openChromium(port) {
  // Headless Chrome can't click its host prompt. Grant only the fake judge's host in this temporary copy.
  const folder = await mkdtemp(join(tmpdir(), "dross-chrome-"));
  await cp(resolve(DIST, "chrome"), folder, { recursive: true });
  const file = join(folder, "manifest.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  if (manifest.optional_host_permissions) manifest.host_permissions.push("http://localhost/*");
  await writeFile(file, JSON.stringify(manifest));
  // CHROMIUM names another build, such as an old version.
  const context = await chromium.launchPersistentContext("", {
    ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chromium" }), headless: true, ignoreHTTPSErrors: true, viewport: { width: 620, height: 900 },
    ignoreDefaultArgs: ["--headless", "--headless=old"],
    args: ["--headless=new", `--disable-extensions-except=${folder}`, `--load-extension=${folder}`, "--ignore-certificate-errors",
      `--host-resolver-rules=MAP x.com 127.0.0.1:${port}, MAP api-dross.conifer.build 127.0.0.1:${port}`],
  });
  // Chromium derives the id of an unpacked extension from its folder.
  const id = [...createHash("sha256").update(folder).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
  const open = async (url) => {
    const page = await context.newPage();
    await page.goto(url);
    return {
      // Playwright passes one argument, so the rest travel in a list.
      run: (run, ...args) => page.evaluate(`(${run})(...${JSON.stringify(args)})`),
      // Chrome 116 draws a tab behind another one so slowly that the picture times out.
      picture: async (file) => { await page.bringToFront(); await page.screenshot({ path: file }); },
      front: () => page.bringToFront(),
      click: (selector) => page.click(selector),
    };
  };
  return {
    name: "Chromium",
    x: await open("https://x.com/home"),
    popup: await open(`chrome-extension://${id}/popup.html`),
    close: async () => { await context.close(); await rm(folder, { recursive: true }); },
  };
}

export async function openFirefox(port) {
  const uuid = "5f0c2a5e-5d1b-4b8e-9a55-0d9f3c1f7a10";
  const binary = process.env.FIREFOX ?? resolve("firefox/firefox");
  if (!existsSync(binary)) throw new Error(`No Firefox at ${binary}. Set FIREFOX to its path.`);
  const options = new firefox.Options().addArguments("-headless", "--width=620", "--height=985").setBinary(binary)
    .setPreference("network.dns.localDomains", "x.com,api-dross.conifer.build")
    .setPreference("network.socket.forcePort", `443=${port}`)
    // Says yes when Dross asks Firefox whether it may send marks.
    .setPreference("extensions.webextOptionalPermissionPrompts", false)
    .setPreference("extensions.webextensions.uuids", JSON.stringify({ "dross@conifer.build": uuid }));
  options.setAcceptInsecureCerts(true);
  const driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options)
    .setFirefoxService(new firefox.ServiceBuilder(await download()).addArguments("--allow-system-access")).build();
  const packed = join(await mkdtemp(join(tmpdir(), "dross-firefox-")), "dross.zip");
  execFileSync("zip", ["-qr", packed, "."], { cwd: join(DIST, "firefox") });
  await driver.installAddon(packed, true);
  const open = async (url) => {
    const before = await driver.getAllWindowHandles();
    // Only Firefox itself may open an extension's page.
    await driver.setContext(firefox.Context.CHROME);
    await driver.executeScript(`gBrowser.selectedTab = gBrowser.addTab(arguments[0], {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`, url);
    await driver.setContext(firefox.Context.CONTENT);
    const handle = await driver.wait(async () => (await driver.getAllWindowHandles()).find((h) => !before.includes(h)), 5000);
    await driver.switchTo().window(handle);
    await driver.wait(() => driver.executeScript("return document.readyState === 'complete' && location.href !== 'about:blank'"), 5000);
    const front = () => driver.switchTo().window(handle);
    return {
      run: async (run, ...args) => {
        await front();
        const answer = await driver.executeAsyncScript(
          `const done = arguments[arguments.length - 1];
           (async () => (${run})(...${JSON.stringify(args)}))().then((value) => done({ value }), (error) => done({ error: String(error) }));`);
        if (answer.error) throw new Error(answer.error);
        return answer.value;
      },
      picture: async (file) => { await front(); await writeFile(file, await driver.takeScreenshot(), "base64"); },
      front,
      click: async (selector) => { await front(); await driver.findElement(By.css(selector)).click(); },
    };
  };
  return {
    name: "Firefox",
    x: await open(`https://x.com:${port}/home`),
    popup: await open(`moz-extension://${uuid}/popup.html`),
    close: () => driver.quit(),
  };
}
