// The settings window.
import type { Report } from "./content";
import { change, readExamples, readSettings, type Change, type Mode, type Settings, type Surface } from "./settings";

const HINTS: Record<Mode, string> = {
  remove: "Takes clear cases off the page and lists them below. Less certain ones fold into one line.",
  fold: "Folds clear cases into one line you can open. Less certain ones get a label.",
  label: "Adds a line above the post that says why. Nothing is hidden.",
  off: "Dross leaves every post alone.",
};

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const inputs = (selector: string) => [...document.querySelectorAll<HTMLInputElement>(selector)];
const places = inputs(".places input");

function draw(settings: Settings): void {
  for (const input of inputs('[name="mode"]')) input.checked = input.value === settings.mode;
  for (const input of inputs('[name="level"]')) input.checked = Number(input.value) === settings.level;
  for (const input of places) input.checked = settings.surfaces[input.name as Surface];
  byId("mode-hint").textContent = HINTS[settings.mode];
  byId<HTMLInputElement>("collecting").checked = settings.collecting;
  byId("allowed-count").textContent = settings.allowed.length ? String(settings.allowed.length) : "";
  byId("allowed-empty").hidden = settings.allowed.length > 0;
  byId("allowed").replaceChildren(...settings.allowed.map((handle) =>
    createItem(`@${handle}`, "Remove", `Remove @${handle}`, () => save({ disallow: handle }))));
}

function createItem(text: string | Node, name: string, label: string, run: () => void): HTMLLIElement {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = name;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", run);
  item.append(text, button);
  return item;
}

/** Draws what was really saved, so a change that failed jumps back. */
async function save(what: Change): Promise<void> {
  await change(what).catch(console.error);
  draw(await readSettings());
}

async function drawExamples(): Promise<void> {
  const total = Object.keys(await readExamples()).length;
  byId("example-count").textContent = total ? String(total) : "";
  byId<HTMLButtonElement>("export").disabled = total === 0;
  byId<HTMLButtonElement>("clear").disabled = total === 0;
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
  const labelled = sum((report) => report.labelled), waiting = sum((report) => report.waiting);
  byId("count").textContent = reports.length
    ? `${sum((report) => report.read)} read, ${removed.length} cleaned up${labelled ? `, ${labelled} labelled` : ""}${waiting ? `, ${waiting} to go` : ""}`
    : "Open X to use Dross";
  byId("removed-count").textContent = removed.length ? String(removed.length) : "";
  byId("removed-empty").hidden = removed.length > 0;
  byId("removed").replaceChildren(...removed.map(({ tab, id, author, reasons }) => {
    const text = document.createElement("span");
    const why = document.createElement("small");
    why.textContent = reasons.join(", ");
    text.append(`@${author}`, why);
    return createItem(text, "Show", `Show the post by @${author}`, async () => {
      await chrome.tabs.sendMessage(tab, { show: id });
      setTimeout(drawReport, 100);
    });
  }));
}

for (const input of inputs('[name="mode"]')) input.addEventListener("change", () => save({ set: { mode: input.value as Mode } }));
for (const input of inputs('[name="level"]')) input.addEventListener("change", () => save({ set: { level: Number(input.value) } }));
for (const input of places) {
  input.addEventListener("change", () => {
    save({ set: { surfaces: Object.fromEntries(places.map((p) => [p.name, p.checked])) as Settings["surfaces"] } });
  });
}
byId<HTMLInputElement>("collecting").addEventListener("change", (event) => {
  save({ set: { collecting: (event.target as HTMLInputElement).checked } });
});

byId("export").addEventListener("click", async () => {
  const lines = Object.values(await readExamples()).map((example) => JSON.stringify(example));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "application/x-ndjson" }));
  link.download = "dross-examples.jsonl";
  link.click();
});

byId("clear").addEventListener("click", async () => {
  if (!confirm("Delete all saved examples from this device?")) return;
  await change({ clearExamples: true }).catch(console.error);
  await drawExamples();
});

await Promise.all([readSettings().then(draw), drawExamples(), drawReport()]);
