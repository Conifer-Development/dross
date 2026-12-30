// Builds dist/chrome and dist/firefox from build/dross.wasm and the extension's source.
// With --second-look it builds dist/second-look instead: the same extension, plus a second look by a server of your own. That part is
// switched off in the Dross people install. Its tests run on this copy.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const secondLook = process.argv.includes("--second-look"), dist = secondLook ? "dist/second-look" : "dist";
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const icons = Object.fromEntries([16, 32, 48, 128].map((n) => [n, `icons/${n}.png`]));

const PAGES = ["https://x.com/*", "https://twitter.com/*"];

const manifest = {
  manifest_version: 3,
  name: "Dross",
  version,
  description: "Takes slop, spam and engagement farming out of your X feed. Runs on your device.",
  icons,
  permissions: ["storage"],
  // Only requested for the host someone chooses for a second look.
  ...(secondLook && { optional_host_permissions: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"] }),
  // Lets the background page start the engine, and nothing else.
  content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" },
  action: { default_title: "Dross", default_popup: "popup.html", default_icon: icons },
  content_scripts: [
    // Among X's own scripts, to read the whole text of a post X cut short. It has no access to the extension.
    { matches: PAGES, js: ["whole.js"], run_at: "document_idle", world: "MAIN" },
    { matches: PAGES, js: ["content.js"], css: ["page.css"], run_at: "document_idle" },
  ],
};
const targets = {
  chrome: {
    minimum_chrome_version: "116",
    background: { service_worker: "background.js" },
    // The same access the content script has. It lets Dross start in tabs that are already open.
    permissions: ["storage", "scripting"],
    host_permissions: PAGES,
  },
  firefox: {
    background: { scripts: ["background.js"] },
    browser_specific_settings: {
      gecko: { id: "dross@conifer.build", strict_min_version: "140.0", data_collection_permissions: { required: ["none"], optional: ["websiteContent", "personalCommunications"] } },
      gecko_android: { strict_min_version: "142.0" },
    },
  },
};

await rm(dist, { recursive: true, force: true });
for (const [name, extra] of Object.entries(targets)) {
  const out = `${dist}/${name}`;
  await mkdir(`${out}/icons`, { recursive: true });
  // Content scripts can't be modules, so each file is one function that may wait.
  for (const entry of ["background", "content", "popup", "whole"]) {
    const { outputFiles } = await build({
      entryPoints: [`extension/src/${entry}.ts`], bundle: true, format: "esm", target: "es2022",
      loader: { ".wasm": "binary" }, write: false, define: { SECOND_LOOK: String(secondLook) },
    });
    await writeFile(`${out}/${entry}.js`, `(async () => {\n${outputFiles[0].text}})();\n`);
  }
  for (const file of ["page.css", "popup.css", "model.bin", "ordinary.bin"]) await cp(`extension/${file}`, `${out}/${file}`);
  const popup = await readFile("extension/popup.html", "utf8");
  await writeFile(`${out}/popup.html`, secondLook ? popup : popup.replace(/ *<section id="second-look">.*?<\/section>\n\n?/s, ""));
  for (const file of Object.values(icons)) await cp(`extension/${file}`, `${out}/${file}`);
  await cp("assets/inter-tight.woff2", `${out}/inter-tight.woff2`);
  for (const file of ["LICENSE", "NOTICE"]) await cp(file, `${out}/${file}`);
  await writeFile(`${out}/manifest.json`, JSON.stringify({ ...manifest, ...extra }, null, 2) + "\n");
}
console.log(`Built Dross ${version} in ${dist}/chrome and ${dist}/firefox`);
