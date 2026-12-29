// Receives the marks people chose to send, and deletes them when they change their mind.
//
//   POST   /marks  { sender, version, marks: [{ post, slop, text, reply, score }] }   `slop: null` takes a mark back
//   DELETE /marks  { sender }                                                         deletes everything that copy sent
//
// `sender` is a random secret each copy of Dross makes for itself. Only its hash is stored.

/** Enough for any honest copy, and it keeps one address from filling the database. */
const MOST_BYTES = 300_000;
const MOST_MARKS = 20;
const MOST_FROM_ONE = 5000;
const MOST_TEXT = 4000;

interface Mark {
  post: string;
  slop: boolean | null;
  text: string;
  reply: boolean;
  score: number | null;
}

const HEADERS = {
  // Any copy of Dross may call this, and its address differs between browsers. Nothing here depends on cookies.
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, DELETE",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
};
const answer = (status: number) => new Response(null, { status, headers: HEADERS });

export default {
  async fetch(request, env): Promise<Response> {
    if (new URL(request.url).pathname !== "/marks") return answer(404);
    if (request.method === "OPTIONS") return answer(204);
    if (request.method !== "POST" && request.method !== "DELETE") return answer(405);
    const { success } = await env.LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "" });
    if (!success) return answer(429);

    const text = await readBody(request);
    if (text === undefined) return answer(413);
    const body = parse(text);
    if (!body || !isSecret(body.sender)) return answer(400);
    const sender = await hash(body.sender);
    try {
      if (request.method === "DELETE") {
        await env.DB.prepare("DELETE FROM marks WHERE sender = ?").bind(sender).run();
        return answer(204);
      }
      return answer(await save(env.DB, sender, body));
    } catch (error) {
      console.error(JSON.stringify({ message: "couldn't save", error: String(error) }));
      return answer(500);
    }
  },
} satisfies ExportedHandler<Env>;

async function save(db: D1Database, sender: string, { version, marks }: Record<string, unknown>): Promise<number> {
  if (typeof version !== "string" || !/^\d{1,4}(\.\d{1,4}){1,3}$/.test(version)) return 400;
  if (!Array.isArray(marks) || !marks.length || marks.length > MOST_MARKS || !marks.every(isMark)) return 400;
  const before = await db.prepare("SELECT count(*) AS total FROM marks WHERE sender = ?").bind(sender).first<{ total: number }>();
  // Taking marks back always works.
  if ((before?.total ?? 0) + marks.length > MOST_FROM_ONE && marks.some(({ slop }) => slop !== null)) return 409;
  const put = db.prepare(`INSERT INTO marks (sender, post, slop, text, reply, score, version) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (sender, post) DO UPDATE SET slop = excluded.slop, text = excluded.text, reply = excluded.reply,
      score = excluded.score, version = excluded.version, day = excluded.day`);
  const take = db.prepare("DELETE FROM marks WHERE sender = ? AND post = ?");
  await db.batch(marks.map(({ post, slop, text, reply, score }) => slop === null ? take.bind(sender, post)
    : put.bind(sender, post, Number(slop), text, Number(reply), score, version)));
  return 204;
}

const isSecret = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value);

function isMark(value: unknown): value is Mark {
  const mark = value as Mark | null;
  if (typeof mark !== "object" || mark === null || typeof mark.post !== "string" || !/^\d{1,20}$/.test(mark.post)) return false;
  if (mark.slop === null) return true;
  return typeof mark.slop === "boolean" && typeof mark.reply === "boolean"
    && typeof mark.text === "string" && mark.text.length > 0 && mark.text.length <= MOST_TEXT
    && (mark.score === null || Number.isFinite(mark.score));
}

function parse(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;
  } catch {
    return undefined;
  }
}

/** `undefined` when it is too long. Stops reading there, because the length a request claims may be wrong. */
async function readBody(request: Request): Promise<string | undefined> {
  const decoder = new TextDecoder();
  let text = "", size = 0;
  for await (const piece of request.body ?? []) {
    size += piece.length;
    if (size > MOST_BYTES) return undefined;
    text += decoder.decode(piece, { stream: true });
  }
  return text + decoder.decode();
}

async function hash(secret: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
