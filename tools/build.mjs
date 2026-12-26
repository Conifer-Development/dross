// Builds dist/chrome and dist/firefox from build/dross.wasm and the extension's source.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const icons = Object.fromEntries([16, 32, 48, 128].map((n) => [n, `icons/${n}.png`]));

const manifest = {
  manifest_version: 3,
  name: "Dross",
  version,
  description: "Labels or filters posts on X that read like slop. Runs on your device.",
  icons,
  permissions: ["storage"],
  action: { default_title: "Dross", default_popup: "popup.html", default_icon: icons },
  content_scripts: [{ matches: ["https://x.com/*", "https://twitter.com/*"], js: ["content.js"], run_at: "document_idle" }],
};
const targets = {
  chrome: { minimum_chrome_version: "116" },
  firefox: {
    browser_specific_settings: {
      gecko: { id: "dross@conifer.build", strict_min_version: "140.0", data_collection_permissions: { required: ["none"] } },
      gecko_android: { strict_min_version: "142.0" },
    },
  },
};

await rm("dist", { recursive: true, force: true });
for (const [name, extra] of Object.entries(targets)) {
  const out = `dist/${name}`;
  await mkdir(`${out}/icons`, { recursive: true });
  // Content scripts can't be modules, so each file is one function that may wait.
  for (const entry of ["content", "popup"]) {
    const { outputFiles } = await build({
      entryPoints: [`extension/src/${entry}.ts`], bundle: true, format: "esm", target: "es2022",
      loader: { ".wasm": "binary" }, write: false,
    });
    await writeFile(`${out}/${entry}.js`, `(async () => {\n${outputFiles[0].text}})();\n`);
  }
  for (const file of ["popup.html", "popup.css"]) await cp(`extension/${file}`, `${out}/${file}`);
  for (const file of Object.values(icons)) await cp(`extension/${file}`, `${out}/${file}`);
  for (const file of ["LICENSE", "NOTICE"]) await cp(file, `${out}/${file}`);
  await writeFile(`${out}/manifest.json`, JSON.stringify({ ...manifest, ...extra }, null, 2) + "\n");
}
console.log(`Built Dross ${version} in dist/chrome and dist/firefox`);
