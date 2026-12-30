// Builds the website in dist/site from site/, PRIVACY.md and the extension in dist: npm run build, then npm run site.
//
// The Chrome download is made to be dropped on chrome://extensions. Its public key gives it the same id every time, so that
// dropping a newer one replaces the old one and keeps the person's settings and marks. The store refuses this field, so only
// this copy has it.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** The public half of the key in tools/release.mjs. */
const KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAs6Omop+8cDxd9gDinhO5N69WK8FqWevCBN76sLteVPVB36tBZq/tNqsyNXtRcrYB2w0BuSnfNyL3Qn9mEdkeg4+Tl3Col8dT4dX1gGV9CZJzCdc6Ckf+P7FdOJ0q1HuNed/GCYDAXedgxO/sExgR4x7Tt454HDLv1nEHTcCyIB7NnkmddcN87jvNX7HgFaTRCVM7zGHZ43PgRkwIRFv+SUDJ5W9WxdzPuCeq7dICbLFB5HrCLSCTFGdHUgsQ12b2c5Wwww4Put6yoqSuDDSF5bUtvVEkETGYPemuvZjKffE1ed42Asb4uErPIrZHH5qOc+ksRbhMz4XJk4gtehzE7QIDAQAB";
const ID = "jhikadccckflodjnihjpbldmninehcdl";
/** Cloudflare refuses larger files. */
const LARGEST = 25 * 1024 * 1024;
const out = "dist/site";

const need = (ok, message) => { if (!ok) { console.error(message); process.exit(1); } };
const id = [...createHash("sha256").update(Buffer.from(KEY, "base64")).digest("hex").slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
need(id === ID, "KEY is not the key of the installed copies.");

const { version } = JSON.parse(await readFile("package.json", "utf8"));
await rm(out, { recursive: true, force: true });
await cp("site", out, { recursive: true });
await mkdir(`${out}/download`);
for (const file of ["icon.svg", "mark.svg", "inter-tight.woff2", "newsreader-italic.woff2"]) await cp(`assets/${file}`, `${out}/${file}`);

const sizes = {};
for (const [name, extra] of [["chrome", { key: KEY }], ["firefox", {}]]) {
  const folder = await mkdtemp(join(tmpdir(), "dross-site-"));
  await cp(`dist/${name}`, folder, { recursive: true });
  const manifest = JSON.parse(await readFile(join(folder, "manifest.json"), "utf8"));
  need(manifest.version === version, `dist/${name} holds version ${manifest.version}. Run npm run build.`);
  await writeFile(join(folder, "manifest.json"), JSON.stringify({ ...manifest, ...extra }, null, 2) + "\n");
  const file = resolve(out, "download", `dross-${name}.zip`);
  execFileSync("zip", ["-qrX9", file, "."], { cwd: folder });
  await rm(folder, { recursive: true });
  const { size } = await stat(file);
  need(size <= LARGEST, `${file} is ${size} bytes. Cloudflare takes at most ${LARGEST}.`);
  sizes[name] = `${Math.round(size / 1e6)} MB`;
}

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (text) => escape(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
/** The little Markdown that PRIVACY.md uses: headings, paragraphs and lists. */
const page = (await readFile("PRIVACY.md", "utf8")).trim().split(/\n{2,}/).map((block) => {
  const [, marks, title] = block.match(/^(#+) (.+)$/) ?? [];
  if (marks) return `<h${marks.length}>${inline(title)}</h${marks.length}>`;
  if (block.startsWith("- ")) return `<ul>${block.slice(2).split(/\n- /).map((item) => `<li>${inline(item.replace(/\n/g, " "))}</li>`).join("")}</ul>`;
  return `<p>${inline(block.replace(/\n/g, " "))}</p>`;
}).join("\n");

const privacy = await readFile("site/privacy.html", "utf8");
need(privacy.includes("{{PRIVACY}}"), "site/privacy.html has no place for the text.");
await writeFile(`${out}/privacy.html`, privacy.replace("{{PRIVACY}}", () => page));
console.log(`Built the site for Dross ${version} in ${out}: Chrome ${sizes.chrome}, Firefox ${sizes.firefox}`);
