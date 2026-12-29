// Runs in the background page: saves changes, learns from marks, and sends them to the people who make Dross if the person
// agreed. Each of the three waits for its own turn, so that two tabs can't undo each other's changes and a slow connection
// holds up nothing.
import { cut } from "./memory";
import type { Network, Reading } from "./network.ts";
import { readMarks, readSettings, type Change, type Mark, type Marks, type Settings } from "./settings";
import { Learner, MOST_LESSONS } from "./taste.ts";

const RECEIVER = "https://api-dross.conifer.build/marks";
/** What the receiver takes at once. See server/src/index.ts. */
const MOST_AT_ONCE = 20;
const MOST_TEXT = 4000;
const PATIENCE = 15_000;

/** What still has to be sent. */
interface Outbox {
  /** Posts whose mark is new, changed or taken back, each with a number that tells a later change from the one being sent. */
  posts: Record<string, number>;
  /** The names under which this copy sent marks that must be deleted. */
  forget: string[];
}
type Readings = Record<string, Reading>;

const store = chrome.storage.local;
const version = chrome.runtime.getManifest().version;
const read = async <T>(key: string, other: T): Promise<T> => ((await store.get(key))[key] as T | undefined) ?? other;
const readOutbox = () => read<Outbox>("outbox", { posts: {}, forget: [] });

/** How many posts are waiting to be sent. */
export async function readUnsent(): Promise<number> {
  return Object.keys((await readOutbox()).posts).length;
}

/** Runs one thing after another. One that fails doesn't stop the next. */
function queue(): <T>(run: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (run) => {
    const mine = last.then(run);
    last = mine.catch(() => undefined);
    return mine;
  };
}
const changing = queue(), learning = queue(), sending = queue();

/** Fulfilled when the change is saved. Learning and sending come after. */
export async function applyChange(what: Change, wake: () => Promise<Network>): Promise<void> {
  await changing(() => save(what));
  if (!("mark" in what || "unmark" in what || "forgetMarks" in what || "share" in what)) return;
  void learning(() => learn(wake)).catch((error) => console.error("Dross couldn't learn from the marks.", error)).then(send);
}

async function save(what: Change): Promise<void> {
  if ("mark" in what) {
    // The newest go last.
    const { [what.mark.id]: _, ...others } = await readMarks();
    await store.set({ marks: { ...others, [what.mark.id]: what.mark } });
    return post([what.mark]);
  }
  if ("unmark" in what) {
    const { [what.unmark]: gone, ...marks } = await readMarks();
    await store.set({ marks });
    return post(gone ? [gone] : []);
  }
  if ("forgetMarks" in what) {
    await store.remove("marks");
    return withdraw();
  }
  if ("share" in what) {
    await update({ sharing: what.share, asked: true });
    return what.share ? post(Object.values(await readMarks())) : withdraw();
  }
  if ("set" in what) return update(what.set);
  const { allowed, surfaces } = await readSettings();
  if ("surface" in what) return update({ surfaces: { ...surfaces, [what.surface]: what.on } });
  const [handle, more] = "allow" in what ? [what.allow, [what.allow]] : [what.disallow, []];
  return update({ allowed: [...allowed.filter((other) => other !== handle), ...more] });
}

async function update(some: Partial<Settings>): Promise<void> {
  await store.set({ preferences: { ...(await readSettings()), ...some } });
}

/** Only posts that anyone can read are ever sent. */
async function post(marks: Mark[]): Promise<void> {
  if (!(await readSettings()).sharing) return;
  const outbox = await readOutbox();
  for (const { id, open } of marks) if (open) outbox.posts[id] = Math.random();
  await store.set({ outbox });
}

async function withdraw(): Promise<void> {
  const { forget } = await readOutbox(), sender = await read("sender", "");
  await store.set({ outbox: { posts: {}, forget: sender ? [...forget, sender] : forget } });
  await store.remove("sender");
}

let learner: Promise<Learner> | undefined;
async function loadLearner(): Promise<Learner> {
  const file = await fetch(chrome.runtime.getURL("ordinary.bin"));
  return new Learner(await file.arrayBuffer());
}

/** Reads the marked posts it hasn't read in this version, then works out what they teach. */
async function learn(wake: () => Promise<Network>): Promise<void> {
  const marks = Object.values(await readMarks()).slice(-MOST_LESSONS);
  if (!marks.length) return store.remove(["readings", "taste"]);
  const before = await read<{ version: string; all: Readings }>("readings", { version, all: {} });
  const all: Readings = {};
  for (const { id, text } of marks) {
    // A new version may have another model.
    let reading = before.version === version ? before.all[id] : undefined;
    if (!reading) {
      reading = (await wake()).read(text);
      // Lets posts on a page go in between.
      await new Promise((done) => setTimeout(done));
    }
    if (reading) all[id] = reading;
  }
  const lessons = marks.flatMap(({ id, slop }) => (all[id] ? [{ ...all[id], slop }] : []));
  learner ??= loadLearner().catch((error) => { learner = undefined; throw error; });
  await store.set({ readings: { version, all }, taste: { version, learned: (await learner).learn(lessons) } });
}

/** Call when the background page starts. After an update the marks have to be read again. */
export async function start(wake: () => Promise<Network>): Promise<void> {
  await changing(adopt);
  const taste = await read<{ version?: string }>("taste", {});
  if (taste.version !== version && Object.keys(await readMarks()).length) await learning(() => learn(wake));
  await send();
}

/** Before 0.6.0, marks were examples to export. Dross didn't note who could read those posts, so they are never sent. */
async function adopt(): Promise<void> {
  const examples = await read<Record<string, Omit<Mark, "open">> | undefined>("examples", undefined);
  if (!examples) return;
  const old: Marks = Object.fromEntries(Object.entries(examples).map(([id, example]) => [id, { ...example, open: false }]));
  await store.set({ marks: { ...old, ...(await readMarks()) } });
  await store.remove("examples");
}

/** Sends what is waiting. What fails stays, for the next time Dross wakes or something is marked. */
export function send(): Promise<void> {
  return sending(async () => {
    for (const sender of (await readOutbox()).forget) {
      if (!(await call("DELETE", { sender }))) return;
      await changing(async () => {
        const { posts, forget } = await readOutbox();
        await store.set({ outbox: { posts, forget: forget.filter((other) => other !== sender) } });
      });
    }
    for (let next = await changing(pack); next; next = await changing(pack)) {
      if (!(await call("POST", next.body))) return;
      const { waiting } = next;
      await changing(async () => {
        const { posts, forget } = await readOutbox();
        for (const [id, change] of waiting) if (posts[id] === change) delete posts[id];
        await store.set({ outbox: { posts, forget } });
      });
    }
  });
}

/** The next marks to send, if there are any and sending them is still all right. */
async function pack() {
  const waiting = Object.entries((await readOutbox()).posts).slice(0, MOST_AT_ONCE);
  if (!waiting.length || !(await readSettings()).sharing || !(await maySend())) return undefined;
  const sender = await read("sender", "") || crypto.randomUUID();
  await store.set({ sender });
  const [marks, { all }] = [await readMarks(), await read<{ all: Readings }>("readings", { all: {} })];
  return { waiting, body: { sender, version, marks: waiting.map(([post]) => {
    const mark = marks[post];
    if (!mark) return { post, slop: null };
    return { post, slop: mark.slop, text: cut(mark.text, MOST_TEXT), reply: mark.reply, score: all[post]?.score ?? null };
  }) } };
}

export const POST_DATA = ["websiteContent", "personalCommunications"];

/** Firefox asks people itself, and they can take it back in its settings. */
export async function maySend(): Promise<boolean> {
  const { data_collection } = await chrome.permissions.getAll() as { data_collection?: string[] };
  return !data_collection || POST_DATA.every((key) => data_collection.includes(key));
}

/** Whether it is done with. What the receiver will never take is, or it would hold up everything after it. */
async function call(method: string, body: unknown): Promise<boolean> {
  const answer = await fetch(RECEIVER, {
    method, body: JSON.stringify(body), headers: { "content-type": "application/json" }, credentials: "omit",
    referrerPolicy: "no-referrer", signal: AbortSignal.timeout(PATIENCE),
  }).catch(() => undefined);
  const refused = answer !== undefined && [400, 409, 413].includes(answer.status);
  if (refused) console.error(`Dross: the receiver refused some marks (${answer.status}).`);
  return answer?.ok === true || refused;
}
