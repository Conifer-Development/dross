// Settings and saved examples, kept in the browser's local extension storage.

/** What happens to clear cases. `remove` takes them off the page and `fold` leaves one line. */
export type Mode = "remove" | "fold" | "label" | "off";
export type Surface = "forYou" | "following" | "replies" | "search" | "elsewhere";

export interface Settings {
  mode: Mode;
  /** 0 relaxed, 1 balanced, 2 strict. */
  level: number;
  surfaces: Record<Surface, boolean>;
  /** Handles, in lower case and without the @, that are never labelled or filtered. */
  allowed: string[];
  /** Shows "Slop" and "Fine" buttons on posts, to build a test set. */
  collecting: boolean;
}

export const DEFAULTS: Settings = {
  mode: "remove",
  level: 1,
  surfaces: { forYou: true, following: false, replies: true, search: true, elsewhere: false },
  allowed: [],
  collecting: false,
};

/** A post someone judged by hand. It stays on the device until they export it. */
export interface Example {
  id: string;
  text: string;
  reply: boolean;
  slop: boolean;
}

export async function readSettings(): Promise<Settings> {
  const { preferences } = await chrome.storage.local.get("preferences");
  const saved = (preferences ?? {}) as Partial<Settings>;
  return { ...DEFAULTS, ...saved, surfaces: { ...DEFAULTS.surfaces, ...saved.surfaces } };
}

/** One thing to change. The rest stays as it is, whatever another tab does at the same time. */
export type Change =
  | { set: Partial<Omit<Settings, "allowed" | "surfaces">> }
  | { surface: Surface; on: boolean }
  | { allow: string }
  | { disallow: string }
  | { example: Example }
  | { clearExamples: true };

/** Asks the background page, which makes one change at a time. Fails when it wasn't saved. */
export async function change(what: Change): Promise<void> {
  const answer: { error?: string } | undefined = await chrome.runtime.sendMessage({ change: what });
  if (!answer || answer.error) throw new Error(`Dross couldn't save: ${answer?.error ?? "no answer"}`);
}

/** Only the background page calls this. */
export async function applyChange(what: Change): Promise<void> {
  if ("clearExamples" in what) return chrome.storage.local.remove("examples");
  if ("example" in what) {
    return chrome.storage.local.set({ examples: { ...(await readExamples()), [what.example.id]: what.example } });
  }
  const before = await readSettings();
  const others = (handle: string) => before.allowed.filter((other) => other !== handle);
  const update: Partial<Settings> = "set" in what ? what.set
    : "surface" in what ? { surfaces: { ...before.surfaces, [what.surface]: what.on } }
    : "allow" in what ? { allowed: [...others(what.allow), what.allow] } : { allowed: others(what.disallow) };
  await chrome.storage.local.set({ preferences: { ...before, ...update } });
}

export async function readExamples(): Promise<Record<string, Example>> {
  const { examples } = await chrome.storage.local.get("examples");
  return (examples ?? {}) as Record<string, Example>;
}

export function onStorageChange(run: () => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.preferences || changes.examples)) run();
  });
}
