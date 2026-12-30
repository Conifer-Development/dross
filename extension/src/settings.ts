// Settings and marks, kept in the browser's local extension storage.
import type { Taste } from "./taste";

/** What happens to clear cases. `remove` takes them off the page and `fold` leaves one line. */
export type Mode = "remove" | "fold" | "label";
export type Surface = "forYou" | "following" | "replies" | "search" | "elsewhere";

export interface Settings {
  on: boolean;
  mode: Mode;
  surfaces: Record<Surface, boolean>;
  /** Handles, in lower case and without the @, that are never labelled or filtered. */
  allowed: string[];
  /** Whether marks are sent to the people who make Dross. Off until someone says yes. */
  sharing: boolean;
  secondLook: boolean;
  judge: string;
  /** Whether Dross has asked for that. It asks once. */
  asked: boolean;
}

/** No hosted judge yet. */
const JUDGE = "";

export function judgeAddress(input: string): string {
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/\.+$/, "");
    if (host.includes("*") || url.username || url.password || url.search || url.hash || /(^|\.)(x|twitter)\.com$/i.test(host)) return "";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) return "";
    return (url.origin + url.pathname).replace(/\/+$/, "");
  } catch {
    return "";
  }
}

/** Match patterns cover the host. The request itself uses the exact address, including port and path. */
export function judgePermission(address: string): chrome.permissions.Permissions {
  const url = new URL(address);
  return { origins: [`${url.protocol}//${url.hostname}/*`] };
}

export const DEFAULTS: Settings = {
  on: true,
  mode: "remove",
  surfaces: { forYou: true, following: false, replies: true, search: true, elsewhere: false },
  allowed: [],
  sharing: false,
  secondLook: false,
  judge: JUDGE,
  asked: false,
};

/** A post someone called slop, or not slop. */
export interface Mark {
  id: string;
  /** Lower case, without the @. Missing in marks from before 0.6.0. */
  author?: string;
  text: string;
  reply: boolean;
  slop: boolean;
  /** Whether anyone can read the post on X. The others are never sent. */
  open: boolean;
}

export type Marks = Record<string, Mark>;

export async function readSettings(): Promise<Settings> {
  const { preferences } = await chrome.storage.local.get("preferences");
  const saved = (preferences ?? {}) as Partial<Omit<Settings, "mode">> & { mode?: Mode | "off" };
  // Before 0.6.0, "off" was one of the modes.
  const { mode = DEFAULTS.mode, on = true } = saved;
  const judge = judgeAddress(saved.judge ?? JUDGE);
  return {
    judge, secondLook: SECOND_LOOK && !!judge && saved.secondLook === true,
    on: on && mode !== "off", mode: mode === "off" ? DEFAULTS.mode : mode,
    surfaces: { ...DEFAULTS.surfaces, ...saved.surfaces }, allowed: saved.allowed ?? DEFAULTS.allowed,
    sharing: saved.sharing ?? DEFAULTS.sharing, asked: saved.asked ?? DEFAULTS.asked,
  };
}

/** One thing to change. The rest stays as it is, whatever another tab does at the same time. */
export type Change =
  | { set: Partial<Pick<Settings, "on" | "mode" | "asked" | "judge" | "secondLook">> }
  | { surface: Surface; on: boolean }
  | { allow: string }
  | { disallow: string }
  | { mark: Mark }
  | { unmark: string }
  | { forgetMarks: true }
  | { share: boolean };

/** Asks the background page (marks.ts), which makes one change at a time. Fails when it wasn't saved. */
export async function change(what: Change): Promise<void> {
  const answer: { error?: string } | undefined = await chrome.runtime.sendMessage({ change: what });
  if (!answer || answer.error) throw new Error(`Dross couldn't save: ${answer?.error ?? "no answer"}`);
}

export async function readMarks(): Promise<Marks> {
  const { marks } = await chrome.storage.local.get("marks");
  return (marks ?? {}) as Marks;
}

/** What the marks taught Dross. `undefined` before the first one, or when an update hasn't gone over them yet. */
export async function readTaste(): Promise<Taste | undefined> {
  const { taste } = await chrome.storage.local.get("taste");
  const saved = taste as { version: string; learned?: Taste } | undefined;
  return saved?.version === chrome.runtime.getManifest().version ? saved.learned : undefined;
}

export function onStorageChange(run: () => void, ...more: string[]): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && ["preferences", "marks", "taste", ...more].some((key) => changes[key])) run();
  });
}
