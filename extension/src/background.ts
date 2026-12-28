// Runs the learned model for every tab, saves settings, opens them for windows without a toolbar, and starts Dross in X tabs
// that were open before it was installed.
import { start } from "./engine";
import { Network } from "./network.ts";
import { applyChange } from "./settings";

const PAGES = ["https://x.com/*", "https://twitter.com/*"];

/** Loaded when the first post asks for it. The browser may stop this page when nothing does. */
let network: Promise<Network> | undefined;

async function loadNetwork(): Promise<Network> {
  const [engine, file] = await Promise.all([start(), fetch(chrome.runtime.getURL("model.bin"))]);
  return new Network(engine, await file.arrayBuffer());
}

/** Changes to the settings run one after another, so that two tabs can't undo each other's. */
let changes: Promise<void> = Promise.resolve();

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message === "settings") void chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") });
  if (message?.change) {
    changes = changes.then(() => applyChange(message.change)).then(() => reply({}), (error) => reply({ error: String(error) }));
    return true;
  }
  if (typeof message?.judge !== "string") return;
  network ??= loadNetwork();
  network.then((model) => reply(model.score(message.judge) ?? null)).catch((error) => {
    console.error("Dross: the model didn't answer, so signals decide alone.", error);
    // The next post starts a fresh one.
    network = undefined;
    reply(null);
  });
  // Keeps the channel open for the answer.
  return true;
});

chrome.runtime.onInstalled.addListener(async () => {
  // Firefox starts content scripts in open tabs by itself.
  if (!chrome.scripting) return;
  for (const { id } of await chrome.tabs.query({ url: PAGES })) {
    if (id === undefined) continue;
    const target = { tabId: id };
    await chrome.scripting.insertCSS({ target, files: ["page.css"] })
      .then(() => chrome.scripting.executeScript({ target, files: ["content.js"] })).catch(() => undefined);
  }
});
