// Settings and saved examples, kept in the browser's local extension storage.

export type Mode = "off" | "label" | "filter";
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
  mode: "label",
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
  const { settings } = await chrome.storage.local.get("settings");
  const saved = (settings ?? {}) as Partial<Settings>;
  return { ...DEFAULTS, ...saved, surfaces: { ...DEFAULTS.surfaces, ...saved.surfaces } };
}

export async function changeSettings(change: Partial<Settings>): Promise<void> {
  await chrome.storage.local.set({ settings: { ...(await readSettings()), ...change } });
}

export async function readExamples(): Promise<Record<string, Example>> {
  const { examples } = await chrome.storage.local.get("examples");
  return (examples ?? {}) as Record<string, Example>;
}

export async function saveExample(example: Example): Promise<void> {
  await chrome.storage.local.set({ examples: { ...(await readExamples()), [example.id]: example } });
}

export function onStorageChange(run: () => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.settings || changes.examples)) run();
  });
}
