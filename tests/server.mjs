// Serves the page built like X over HTTPS, with a certificate made on the spot. It also stands in for the service that
// receives marks: `server/` tests the real one.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";

const files = { "/fixture.js": "text/javascript", "/fixture.css": "text/css" };

export async function serve() {
  // Its own folder, so runs at the same time don't swap each other's certificate.
  const folder = await mkdtemp(join(tmpdir(), "dross-certificate-"));
  const [keyFile, certFile] = [join(folder, "test.key"), join(folder, "test.crt")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=x.com",
    "-keyout", keyFile, "-out", certFile], { stdio: "ignore" });
  const [key, cert] = [await readFile(keyFile), await readFile(certFile)];
  await rm(folder, { recursive: true });
  const inbox = { down: false, marks: new Map() };
  const server = createServer({ key, cert }, async (request, response) => {
    if (request.headers.host.startsWith("api-dross.")) {
      response.setHeader("access-control-allow-origin", "*").setHeader("access-control-allow-headers", "content-type")
        .setHeader("access-control-allow-methods", "POST, DELETE");
      if (request.method === "OPTIONS") return response.writeHead(204).end();
      const { sender, marks } = JSON.parse((await request.toArray()).join(""));
      if (inbox.down) return response.writeHead(503).end();
      const mine = inbox.marks.get(sender) ?? new Map();
      for (const { post, ...mark } of marks ?? []) mark.slop === null ? mine.delete(post) : mine.set(post, mark);
      request.method === "DELETE" ? inbox.marks.delete(sender) : inbox.marks.set(sender, mine);
      return response.writeHead(204).end();
    }
    const file = files[request.url] ? request.url : "/fixture.html";
    // Tighter than X's own policy, so passing here means X's policy is fine too. Chrome before 159 starts the engine only on
    // pages that allow WebAssembly. Both of X's sites allowed it on 27 Dec 2026, so those versions get a page that does.
    const chrome = Number(request.headers["user-agent"]?.match(/Chrome\/(\d+)/)?.[1] ?? 159);
    const scripts = chrome < 159 ? "'self' 'wasm-unsafe-eval'" : "'self'";
    response.setHeader("content-security-policy", `default-src 'self'; script-src ${scripts}; style-src 'self'`);
    response.setHeader("content-type", files[file] ?? "text/html");
    response.end(await readFile(`tests${file}`));
  }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  return { inbox, port: server.address().port, close: () => server.close() };
}
