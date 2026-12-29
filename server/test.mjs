// Runs the service against a real D1 database on this computer.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";
import worker from "./src/index.ts";

const folder = await mkdtemp(join(tmpdir(), "dross-marks-"));
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "dross-marks", "--local", "--persist-to", folder],
  { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" } });
const { env: real, dispose } = await getPlatformProxy({ persist: { path: join(folder, "v3") } });
let allowed = true;
const env = { DB: real.DB, LIMIT: { limit: async () => ({ success: allowed }) } };

const [ana, ben] = [crypto.randomUUID(), crypto.randomUUID()];
const mark = (post, more) => ({ post, slop: true, text: "Comment GUIDE and I'll send it.", reply: false, score: 1.25, ...more });
const call = async (method, body, path = "/marks") => {
  const response = await worker.fetch(new Request(`https://api-dross.conifer.build${path}`,
    { method, body: method === "OPTIONS" || method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body) }), env);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  return response.status;
};
const send = (sender, ...marks) => call("POST", { sender, version: "0.6.0", marks });
const rows = async () => (await real.DB.prepare("SELECT post, slop, text, reply, score, version FROM marks ORDER BY post, slop").all()).results;

const tests = {
  async "saves a mark, and a second one for the same post replaces it"() {
    assert.equal(await send(ana, mark("1")), 204);
    assert.equal(await send(ana, mark("1", { slop: false, score: null })), 204);
    assert.deepEqual(await rows(), [{ post: "1", slop: 0, text: mark("1").text, reply: 0, score: null, version: "0.6.0" }]);
  },
  async "keeps what each copy of Dross sent apart"() {
    assert.equal(await send(ben, mark("1"), mark("2")), 204);
    assert.deepEqual((await rows()).map(({ post, slop }) => [post, slop]), [["1", 0], ["1", 1], ["2", 1]]);
  },
  async "takes back one mark, then everything a copy sent"() {
    assert.equal(await send(ben, { post: "2", slop: null }), 204);
    assert.equal((await rows()).length, 2);
    assert.equal(await call("DELETE", { sender: ben }), 204);
    assert.deepEqual((await rows()).map(({ slop }) => slop), [0]);
  },
  async "stores no secret"() {
    const { results } = await real.DB.prepare("SELECT * FROM marks").all();
    assert.ok(!JSON.stringify(results).includes(ana));
    assert.match(results[0].sender, /^[0-9a-f]{64}$/);
  },
  async "refuses what it doesn't understand, and saves none of it"() {
    const before = await rows();
    for (const bad of ["", "[]", "null", "{", { sender: "short", version: "0.6.0", marks: [mark("9")] }, { sender: ana, version: "x", marks: [mark("9")] }])
      assert.equal(await call("POST", bad), 400, JSON.stringify(bad));
    for (const more of [{ post: "x" }, { post: 9 }, { slop: 1 }, { text: "" }, { text: "a".repeat(4001) }, { reply: "no" }, { score: "1" }])
      assert.equal(await send(ana, mark("8"), mark("9", more)), 400, JSON.stringify(more).slice(0, 80));
    assert.equal(await send(ana), 400);
    assert.equal(await send(ana, ...Array.from({ length: 21 }, (_, i) => mark(String(100 + i)))), 400);
    assert.equal(await call("POST", " ".repeat(300_001)), 413);
    assert.deepEqual(await rows(), before);
  },
  async "takes the longest honest request"() {
    assert.equal(await send(ben, ...Array.from({ length: 20 }, (_, i) => mark(String(200 + i), { text: "語".repeat(4000) }))), 204);
    assert.equal(await call("DELETE", { sender: ben }), 204);
  },
  async "stops a copy that sends too much, but lets it take marks back"() {
    const fill = real.DB.prepare("INSERT INTO marks (sender, post, slop, text, reply, version) SELECT sender, ?, 1, 'x', 0, '1.0' FROM marks LIMIT 1");
    for (let i = 0; i < 4999; i += 1000) await real.DB.batch(Array.from({ length: Math.min(1000, 4999 - i) }, (_, n) => fill.bind(String(10_000 + i + n))));
    assert.equal(await send(ana, mark("7")), 409);
    assert.equal(await send(ana, { post: "10000", slop: null }), 204);
    assert.equal(await call("DELETE", { sender: ana }), 204);
    assert.deepEqual(await rows(), []);
  },
  async "answers other paths, methods and floods"() {
    assert.deepEqual([await call("OPTIONS"), await call("GET"), await call("POST", {}, "/")], [204, 405, 404]);
    allowed = false;
    assert.equal(await send(ana, mark("1")), 429);
    allowed = true;
  },
};
let failed = 0;
for (const [title, run] of Object.entries(tests)) {
  try { await run(); } catch (error) { failed++; console.log(`FAIL ${title}\n${error.stack}`); }
}
console.log(`Server: ${Object.keys(tests).length - failed} of ${Object.keys(tests).length} passed`);
await dispose();
await rm(folder, { recursive: true });
process.exitCode = failed ? 1 : 0;
