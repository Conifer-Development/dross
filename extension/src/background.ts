// Runs the learned model for every tab, passes changes on to marks.ts, opens the settings for windows without a toolbar, and
// starts Dross in X tabs that were open before it was installed.
import { start } from "./engine";
import { Network } from "./network.ts";
import { listen, stopJudge } from "./judge";
import { judgePermission, readSettings, type Change, type Settings } from "./settings";
import { applyChange, maySend, POST_DATA, send, start as startMarks } from "./marks";

const PAGES = ["https://x.com/*", "https://twitter.com/*"];

/** Loaded when the first post asks for it. The browser may stop this page when nothing does. */
let network: Promise<Network> | undefined;

async function loadNetwork(): Promise<Network> {
  const [engine, file] = await Promise.all([start(), fetch(chrome.runtime.getURL("model.bin"))]);
  return new Network(engine, await file.arrayBuffer());
}

function wake(): Promise<Network> {
  // After a failure, the next post starts a fresh one.
  return network ??= loadNetwork().catch((error) => { network = undefined; throw error; });
}

function openSettings(at = ""): void {
  void chrome.tabs.create({ url: chrome.runtime.getURL(`popup.html${at}`) });
}

startMarks(wake).catch(console.error);

if (SECOND_LOOK) chrome.runtime.onConnect.addListener(listen);
// A queued question may contain a post that just became ineligible, even in a tab whose page is asleep.
chrome.storage.onChanged.addListener(({ preferences, marks }, area) => {
  if (area !== "local") return;
  if (marks) return stopJudge();
  if (!preferences) return;
  const { oldValue, newValue } = preferences as { oldValue?: Settings; newValue?: Settings };
  // The browser forgets the server too, so nothing can go there until someone says yes again.
  const host = (settings?: Settings) => settings?.secondLook ? judgePermission(settings.judge).origins![0] : undefined;
  const before = host(oldValue);
  if (before && before !== host(newValue)) chrome.permissions.remove({ origins: [before] }).catch(() => undefined);
  if (!newValue?.on || !newValue.secondLook || oldValue?.judge !== newValue.judge
    || JSON.stringify(oldValue.allowed) !== JSON.stringify(newValue.allowed)
    || JSON.stringify(oldValue.surfaces) !== JSON.stringify(newValue.surfaces)) stopJudge();
});

/** The script on X may only pass on what its own buttons do. Everything else is changed in the popup. */
function mayChange(what: Change, sender: chrome.runtime.MessageSender): boolean {
  if (sender.url?.startsWith(chrome.runtime.getURL(""))) return true;
  if ("set" in what) return Object.keys(what.set).every((name) => name === "asked");
  return "mark" in what || "unmark" in what || "allow" in what || ("share" in what && what.share);
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message === "settings") openSettings();
  if (message?.change && mayChange(message.change, sender)) {
    const done = async () => {
      // Firefox only takes a yes from one of our own pages.
      if (message.change.share && !(await maySend())) {
        await applyChange({ set: { asked: true } }, wake);
        openSettings("#share");
      } else await applyChange(message.change, wake);
    };
    done().then(() => reply({}), (error) => reply({ error: String(error) }));
    return true;
  }
  if (message === "wake") {
    wake().catch(() => undefined);
    void send();
  }
  if (typeof message?.judge !== "string") return;
  wake().then((model) => reply(model.read(message.judge) ?? null)).catch((error) => {
    console.error("Dross: the model didn't answer, so signals decide alone.", error);
    network = undefined;
    reply(null);
  });
  // Keeps the channel open for the answer.
  return true;
});

// Someone took back their yes in Firefox's settings.
chrome.permissions.onRemoved.addListener(async ({ data_collection, origins }: chrome.permissions.Permissions & { data_collection?: string[] }) => {
  const revoked = data_collection?.some((key) => POST_DATA.includes(key));
  if (!revoked && !origins?.length) return;
  const { judge, secondLook, sharing } = await readSettings();
  if (revoked && sharing) void applyChange({ share: false }, wake);
  if (secondLook && (revoked || !await chrome.permissions.contains(judgePermission(judge)))) {
    stopJudge();
    await applyChange({ set: { secondLook: false } }, wake);
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  // Firefox starts content scripts in open tabs by itself.
  if (!chrome.scripting) return;
  for (const { id } of await chrome.tabs.query({ url: PAGES })) {
    if (id === undefined) continue;
    const target = { tabId: id };
    await chrome.scripting.insertCSS({ target, files: ["page.css"] })
      .then(() => chrome.scripting.executeScript({ target, files: ["whole.js"], world: "MAIN" }))
      .then(() => chrome.scripting.executeScript({ target, files: ["content.js"] })).catch(() => undefined);
  }
});
