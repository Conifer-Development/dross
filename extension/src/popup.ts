// The settings window.
import type { Report } from "./content";
import { maySend, POST_DATA, readUnsent } from "./marks";
import { change, judgeAddress, judgePermission, onStorageChange, readMarks, readSettings, readTaste, type Change, type Mode, type Surface } from "./settings";

const HINTS: Record<Mode, string> = {
  remove: "Clear cases leave the page. Less certain ones fold into one line.",
  fold: "Clear cases fold into one line you can open. Less certain ones get a label.",
  label: "Nothing is hidden. A line above the post says why it reads like slop.",
};
const PLACES: Record<Surface, string> = {
  forYou: "For You", replies: "replies", search: "search", following: "Following", elsewhere: "profiles, lists",
};

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const inputs = (selector: string) => [...document.querySelectorAll<HTMLInputElement>(selector)];
const places = inputs(".places input");
const [on, sharing] = [byId<HTMLInputElement>("on"), byId<HTMLInputElement>("sharing")];
const judge = byId<HTMLInputElement>("judge"), secondLook = byId<HTMLInputElement>("secondLook");
const some = (total: number, one: string, more = `${one}s`) => `${total.toLocaleString("en")} ${total === 1 ? one : more}`;
/** Whether the browser itself has to ask before anything is sent. Known before the click, because it only asks right after one. */
let mustAsk = false;

async function draw(): Promise<void> {
  const [settings, all, taste, may, unsent] = await Promise.all([readSettings(), readMarks(), readTaste(), maySend(), readUnsent()]);
  mustAsk = !may;
  on.checked = settings.on;
  byId("on-text").textContent = settings.on ? "On" : "Off";
  document.body.classList.toggle("off", !settings.on);
  for (const input of inputs('[name="mode"]')) input.checked = input.value === settings.mode;
  byId("mode-hint").textContent = HINTS[settings.mode];

  for (const input of places) input.checked = settings.surfaces[input.name as Surface];
  byId("places").textContent = places.filter(({ checked }) => checked).map(({ name }) => PLACES[name as Surface]).join(", ") || "nowhere";
  byId("allowed-count").textContent = settings.allowed.length ? String(settings.allowed.length) : "";
  byId("allowed-empty").hidden = settings.allowed.length > 0;
  byId("allowed").replaceChildren(...settings.allowed.map((handle) =>
    createItem(`@${handle}`, "", "", [["Remove", `Remove @${handle}`, () => save({ disallow: handle })]])));

  const marks = Object.values(all).reverse(), slop = marks.filter((mark) => mark.slop).length;
  const said = [slop ? `${slop} as slop` : "", slop < marks.length ? `${marks.length - slop} as not slop` : ""].filter(Boolean).join(" and ");
  byId("untaught").hidden = marks.length > 0;
  byId("taste").hidden = !marks.length;
  byId("taste").textContent = `You marked ${said}. ${taste ? "They have something in common, so Dross now judges other posts like them your way too."
    : "Those posts and copies of them follow your word. When several have something in common, Dross will judge others like them your way too."}`;
  byId("marks-section").hidden = !marks.length;
  byId("marks").replaceChildren(...marks.map(({ id, author, text, slop }) => createItem(text, slop ? "Slop" : "Not slop", author ? `@${author}` : "",
    [["Undo", `Take back the mark on: ${text.slice(0, 80)}`, () => save({ unmark: id })]])));

  if (SECOND_LOOK) {
    if (settings.secondLook || document.activeElement !== judge) judge.value = settings.judge;
    secondLook.checked = settings.secondLook && may && await chrome.permissions.contains(judgePermission(settings.judge));
    judge.readOnly = secondLook.checked;
    checkAddress();
  }

  sharing.checked = settings.sharing && may;
  const open = marks.filter((mark) => mark.open).length;
  byId("sharing-hint").textContent = !sharing.checked
    ? "Sends the text and link of posts you mark, and your verdict. Posts from locked accounts stay here."
    : `${some(open - unsent, "mark")} sent${unsent ? `, ${unsent} waiting` : ""}. Turning this off deletes them from our server.`;
}

/** One entry of a list. `strong` stands out in the line below the text. */
function createItem(text: string, strong: string, more: string, actions: [name: string, label: string, run: () => void][]): HTMLLIElement {
  const item = document.createElement("li"), box = document.createElement("div"), line = document.createElement("p");
  line.textContent = text;
  box.append(line);
  if (strong || more) {
    const below = document.createElement("small"), first = document.createElement("b");
    first.textContent = strong;
    below.append(...(strong ? [first] : []), strong && more ? " · " : "", more);
    box.append(below);
  }
  item.append(box, ...actions.map(([name, label, run]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", run);
    return button;
  }));
  return item;
}

/** Draws what was really saved, so a change that failed jumps back. */
async function save(what: Change): Promise<void> {
  await change(what).catch(console.error);
  await draw();
}

/** Asks every tab, because X may be in another window. Only tabs with X open answer. */
async function drawReport(): Promise<void> {
  const tabs = await chrome.tabs.query({});
  const answers = await Promise.all(tabs.map(async ({ id }) => {
    const report: Report | undefined = id === undefined ? undefined : await chrome.tabs.sendMessage(id, { report: true }).catch(() => undefined);
    return report && { tab: id!, ...report };
  }));
  const reports = answers.filter((answer) => answer !== undefined);
  const removed = reports.flatMap(({ tab, removed }) => removed.map((post) => ({ tab, ...post })));
  const sum = (count: (report: Report) => number) => reports.reduce((total, report) => total + count(report), 0);
  const labelled = sum((report) => report.labelled), waiting = sum((report) => report.waiting), read = sum((report) => report.read);
  byId("count").textContent = reports.length ? (removed.length + labelled).toLocaleString("en") : "";
  byId("count-text").textContent = !reports.length ? "Open X and Dross gets to work."
    : `of ${some(read, "post")} read like slop${waiting ? `, ${waiting} to go` : ""}`;
  byId("removed-section").hidden = removed.length === 0;
  byId("removed").replaceChildren(...removed.map(({ tab, id, author, text, reasons }) => {
    const tell = async (what: object) => {
      await chrome.tabs.sendMessage(tab, what).catch(() => undefined);
      setTimeout(drawReport, 150);
    };
    return createItem(text, "", `@${author} · ${reasons.join(", ")}`, [
      ["Show", `Show the post by @${author}`, () => tell({ show: id })],
      ["Not slop", `Mark the post by @${author} as not slop`, () => tell({ fine: id })],
    ]);
  }));
}

on.addEventListener("change", () => save({ set: { on: on.checked } }));
for (const input of inputs('[name="mode"]')) input.addEventListener("change", () => save({ set: { mode: input.value as Mode } }));
for (const input of places) input.addEventListener("change", () => save({ surface: input.name as Surface, on: input.checked }));
sharing.addEventListener("change", async () => {
  const share = sharing.checked;
  const wanted = { data_collection: POST_DATA } as chrome.permissions.Permissions;
  if (share && mustAsk && !(await chrome.permissions.request(wanted))) return draw();
  await save({ share });
});
function checkAddress(): void {
  const valid = !!judgeAddress(judge.value);
  judge.setAttribute("aria-invalid", String(!!judge.value && !valid));
  secondLook.disabled = !valid && !secondLook.checked;
}

if (SECOND_LOOK) {
  judge.addEventListener("input", checkAddress);
  secondLook.addEventListener("change", async () => {
    if (!secondLook.checked) return save({ set: { secondLook: false } });
    const address = judgeAddress(judge.value);
    if (!address) return draw();
    secondLook.disabled = true;
    const wanted = { ...judgePermission(address), ...(mustAsk && { data_collection: POST_DATA }) };
    if (!await chrome.permissions.request(wanted).catch(() => false)) return draw();
    await save({ set: { judge: address, secondLook: true } });
  });
}

byId("forget").addEventListener("click", async () => {
  if (confirm("Forget every post you marked? Dross goes back to how it was, and marks you sent are deleted too.")) await save({ forgetMarks: true });
});

// Learning and sending go on after a change is saved.
onStorageChange(() => void draw(), "outbox");
await Promise.all([draw(), drawReport()]);
if (location.hash === "#share") sharing.focus();
