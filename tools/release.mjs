// Gathers what a release publishes in dist/release, from the build in dist: node tools/release.mjs v0.3.0
//
// Installed copies read updates.xml and dross.crx from the newest release, so both must be in every release, under these names.
import { execFileSync } from "node:child_process";
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";

/** The id every installed copy has. Another key would make another extension, and no copy would update. */
const ID = "jhikadccckflodjnihjpbldmninehcdl";
const out = "dist/release";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const need = (ok, message) => { if (!ok) { console.error(message); process.exit(1); } };

need(process.argv[2] === `v${version}`, `The tag is ${process.argv[2]} and package.json says ${version}.`);
for (const name of ["chrome", "firefox"]) {
  const built = JSON.parse(await readFile(`dist/${name}/manifest.json`, "utf8")).version;
  need(built === version, `dist/${name} holds version ${built}. Run npm run build.`);
}
const notes = (await readFile("CHANGELOG.md", "utf8")).split(/^## /m).find((part) => part.startsWith(`${version} `));
need(notes, `CHANGELOG.md has no entry for ${version}.`);
need(process.env.DROSS_KEY, "Set DROSS_KEY to the signing key.");
const publicKey = createPublicKey(createPrivateKey(await readFile(process.env.DROSS_KEY))).export({ type: "spki", format: "der" });
const id = [...createHash("sha256").update(publicKey).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
need(id === ID, "This is not the key that signed the installed copies.");

execFileSync("node", ["tools/pack.mjs"], { stdio: "inherit" });
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const file of ["dross.crx", "updates.xml"]) await copyFile(`dist/linux/${file}`, `${out}/${file}`);
execFileSync("tar", ["czf", "release/dross-linux.tar.gz", "--transform", "s,^linux,dross-linux,", "--owner=0", "--group=0", "linux"], { cwd: "dist" });
for (const name of ["chrome", "firefox"]) execFileSync("zip", ["-qrX", `../release/dross-${name}.zip`, "."], { cwd: `dist/${name}` });
await writeFile("dist/notes.md", notes.slice(notes.indexOf("\n") + 1).trim() + "\n");
console.log(`Dross ${version} is ready in ${out}`);
