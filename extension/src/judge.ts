// One queue for all tabs. Only the address the person chose may receive a batch.
import { maySend } from "./marks";
import { judgePermission, readSettings } from "./settings";

export interface Question {
  text: string;
  quoted?: string;
  pictures?: number;
  earlier?: string[];
}

interface Entry {
  body: string;
  size: number;
  key: string;
  judge: string;
  ports: Set<chrome.runtime.Port>;
  ready: number;
}

const BATCH = 16, WAIT = 150, LIMIT = 128 * 1024;
/** Characters in an answer. Sixteen scores need a few hundred. */
const MOST = 4096;
const encoder = new TextEncoder();
const pending = new Map<string, Entry>();
const answers = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;
let busy: AbortController | undefined;
let retry = 0, delay = 1000;
let generation = 0;

/** A switch or permission can change while a group is filling, or while the server is reading it. */
export function stopJudge(): void {
  generation++;
  clearTimeout(timer);
  busy?.abort();
  for (const entry of pending.values()) finish(entry);
  answers.clear();
  retry = 0;
  delay = 1000;
}

function finish(entry: Entry, score?: number): void {
  pending.delete(entry.key);
  for (const port of entry.ports) {
    try { port.postMessage(score ?? null); } catch { /* The tab closed. */ }
  }
}

/** A port belongs to one article. Closing it takes that question out of the queue. */
export function listen(port: chrome.runtime.Port): void {
  if (port.name !== "secondLook") return;
  let closed = false;
  let entry: Entry | undefined;
  port.onDisconnect.addListener(() => {
    closed = true;
    entry?.ports.delete(port);
  });
  const receive = async ({ judge, question }: { judge: string; question: Question }) => {
    port.onMessage.removeListener(receive);
    const now = generation;
    // Only the fields in the judge's contract go on the wire.
    const { text, quoted, pictures, earlier } = question;
    const body = JSON.stringify({ text, quoted, pictures, earlier });
    const hash = await crypto.subtle.digest("SHA-256", encoder.encode(body));
    const key = judge + "|" + String.fromCharCode(...new Uint8Array(hash));
    if (closed) return;
    if (now !== generation) return port.disconnect();
    if (answers.has(key)) return port.postMessage(answers.get(key));
    entry = pending.get(key);
    if (!entry) {
      const size = encoder.encode(body).length + 1;
      if (Date.now() < retry || pending.size >= BATCH * 3 || size >= LIMIT) return port.disconnect();
      entry = { key, judge, size, body, ports: new Set(), ready: Date.now() + WAIT };
      pending.set(key, entry);
    }
    entry.ports.add(port);
    schedule();
  };
  port.onMessage.addListener(receive);
}

function schedule(): void {
  if (busy || !pending.size) return;
  clearTimeout(timer);
  const first = pending.values().next().value!;
  timer = setTimeout(dispatch, pending.size >= BATCH ? 0 : Math.max(0, first.ready - Date.now()));
}

/** Stops reading an answer that is far too long, instead of letting it fill the memory all tabs share. */
async function readAnswer(response: Response): Promise<string> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += value;
    if (text.length > MOST) throw new Error();
  }
}

async function dispatch(): Promise<void> {
  const controller = busy = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  const now = generation;
  try {
    const { on, secondLook, judge } = await readSettings();
    if (!on || !secondLook || !await maySend() || !await chrome.permissions.contains(judgePermission(judge))) {
      if (now === generation) stopJudge();
      return;
    }
    if (now !== generation) return;
    const batch: Entry[] = [];
    let size = 1;
    for (const entry of pending.values()) {
      if (!entry.ports.size || entry.judge !== judge) {
        finish(entry);
        continue;
      }
      if (size + entry.size > LIMIT || batch.length === BATCH) break;
      size += entry.size;
      batch.push(entry);
    }
    if (!batch.length) return;
    const response = await fetch(judge + "/v1/score", {
      method: "POST", headers: { "content-type": "application/json" }, body: "[" + batch.map(({ body }) => body).join(",") + "]",
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error", signal: controller.signal,
    });
    if (!response.ok) throw new Error();
    const { scores } = JSON.parse(await readAnswer(response));
    if (!Array.isArray(scores) || scores.length !== batch.length || !scores.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) throw new Error();
    if (now !== generation) return;
    delay = 1000;
    batch.forEach((entry, i) => {
      answers.set(entry.key, scores[i]);
      if (answers.size > 1000) answers.delete(answers.keys().next().value!);
      finish(entry, scores[i]);
    });
  } catch {
    controller.abort();
    // Don't retry a post or log its text. Give an overloaded server time before the next one.
    if (now !== generation) return;
    retry = Date.now() + delay * (1 + Math.random());
    delay = Math.min(delay * 2, 30_000);
    for (const entry of pending.values()) finish(entry);
  } finally {
    clearTimeout(timeout);
    busy = undefined;
    schedule();
  }
}
