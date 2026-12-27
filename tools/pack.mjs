// Packs dist/chrome into dist/linux, a folder that installs Dross on Linux with no clicks, and writes the update file that
// Chrome checks every few hours. Run `npm run build` first.
//
// The signing key decides the extension's id. It is made once, outside this repo, and must be kept: an update signed with
// another key is a different extension. DROSS_KEY gives another place for it.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

const INSTALLED = "/usr/share/dross/dross.crx";
// Each release holds both files. "latest" makes the first address the same for every version. Tests give their own server.
const RELEASES = process.env.DROSS_RELEASES ?? "https://github.com/Conifer-Development/dross/releases";
const out = "dist/linux";

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };

/** A zip of a folder, with some files swapped. The fixed date makes the same files give the same zip. */
async function zip(folder, swapped) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort();
  const files = [], index = [];
  let offset = 0;
  for (const path of paths) {
    const data = swapped[path.slice(folder.length + 1)] ?? await readFile(path);
    const packed = deflateRawSync(data, { level: 9 });
    const name = Buffer.from(path.slice(folder.length + 1));
    const about = Buffer.concat([u16(20), u16(0x800), u16(8), u16(0), u16(0x21), u32(crc32(data)), u32(packed.length), u32(data.length), u16(name.length), u16(0)]);
    const file = Buffer.concat([u32(0x04034b50), about, name, packed]);
    index.push(Buffer.concat([u32(0x02014b50), u16(20), about, u16(0), u16(0), u16(0), u32(0), u32(offset), name]));
    files.push(file);
    offset += file.length;
  }
  const list = Buffer.concat(index);
  return Buffer.concat([...files, list, u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(list.length), u32(offset), u16(0)]);
}

/** A field of a protocol buffer that holds bytes. */
function field(number, bytes) {
  const varint = (n) => { const b = []; for (; n > 127; n = Math.floor(n / 128)) b.push((n % 128) | 128); return Buffer.from([...b, n]); };
  return Buffer.concat([varint(number * 8 + 2), varint(bytes.length), bytes]);
}

async function readKey() {
  const path = process.env.DROSS_KEY ?? join(homedir(), ".config/dross/signing-key.pem");
  const made = () => generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  // "wx" never replaces a key that is already there.
  await writeFile(path, made(), { flag: "wx", mode: 0o600 }).then(() => console.log(`Made a signing key at ${path}. Keep it: updates need it.`),
    (error) => { if (error.code !== "EEXIST") throw error; });
  return createPrivateKey(await readFile(path));
}

// The CRX3 format: https://chromium.googlesource.com/chromium/src/+/main/components/crx_file/crx3.proto
const key = await readKey();
const publicKey = createPublicKey(key).export({ type: "spki", format: "der" });
const idBytes = createHash("sha256").update(publicKey).digest().subarray(0, 16);
const id = [...idBytes.toString("hex")].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
const manifest = JSON.parse(await readFile("dist/chrome/manifest.json", "utf8"));
const { version } = manifest;
// The store refuses this field, so only this copy has it.
const updating = { ...manifest, update_url: `${RELEASES}/latest/download/updates.xml` };
const archive = await zip("dist/chrome", { "manifest.json": Buffer.from(JSON.stringify(updating, null, 2) + "\n") });
const signed = field(1, idBytes);
const signature = sign("sha256", Buffer.concat([Buffer.from("CRX3 SignedData\0"), u32(signed.length), signed, archive]), key);
const header = Buffer.concat([field(2, Buffer.concat([field(1, publicKey), field(2, signature)])), field(10000, signed)]);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await writeFile(join(out, "dross.crx"), Buffer.concat([Buffer.from("Cr24"), u32(3), u32(header.length), header, archive]));
await writeFile(join(out, `${id}.json`), JSON.stringify({ external_crx: INSTALLED, external_version: version }) + "\n");
await writeFile(join(out, "updates.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">
  <app appid="${id}">
    <updatecheck codebase="${RELEASES}/download/v${version}/dross.crx" version="${version}" />
  </app>
</gupdate>
`);
await copyFile("tools/install.sh", join(out, "install.sh"));
// The installer checks these, so that half a download never replaces a working copy.
const sum = async (file) => `${createHash("sha256").update(await readFile(join(out, file))).digest("hex")}  ${file}\n`;
await writeFile(join(out, "SHA256SUMS"), await sum("dross.crx") + await sum(`${id}.json`));
console.log(`Packed Dross ${version} as ${id} in ${out}`);
