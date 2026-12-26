// The settings window.
import { changeSettings, readExamples, readSettings, type Mode, type Settings, type Surface } from "./settings";

const HINTS: Record<Mode, string> = {
  label: "Adds a line above the post that says why. Nothing is hidden.",
  filter: "Folds clear cases into one line you can open. The rest get a label.",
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
  byId("allowed").replaceChildren(...settings.allowed.map((handle) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Remove";
    button.setAttribute("aria-label", `Remove @${handle}`);
    button.addEventListener("click", () => save({ allowed: settings.allowed.filter((other) => other !== handle) }));
    item.append(`@${handle}`, button);
    return item;
  }));
}

async function save(change: Partial<Settings>): Promise<void> {
  await changeSettings(change);
  draw(await readSettings());
}

async function drawExamples(): Promise<void> {
  const total = Object.keys(await readExamples()).length;
  byId("example-count").textContent = total ? String(total) : "";
  byId<HTMLButtonElement>("export").disabled = total === 0;
  byId<HTMLButtonElement>("clear").disabled = total === 0;
}

async function drawCounts(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // Only a tab with X open answers.
  const counts = tab?.id === undefined ? undefined : await chrome.tabs.sendMessage(tab.id, "counts").catch(() => undefined);
  byId("count").textContent = counts ? `${counts.labelled} labelled, ${counts.filtered} filtered` : "Open X to use Dross";
}

for (const input of inputs('[name="mode"]')) input.addEventListener("change", () => save({ mode: input.value as Mode }));
for (const input of inputs('[name="level"]')) input.addEventListener("change", () => save({ level: Number(input.value) }));
for (const input of places) {
  input.addEventListener("change", () => {
    save({ surfaces: Object.fromEntries(places.map((p) => [p.name, p.checked])) as Settings["surfaces"] });
  });
}
byId<HTMLInputElement>("collecting").addEventListener("change", (event) => {
  save({ collecting: (event.target as HTMLInputElement).checked });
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
  await chrome.storage.local.remove("examples");
  await drawExamples();
});

draw(await readSettings());
await Promise.all([drawExamples(), drawCounts()]);
