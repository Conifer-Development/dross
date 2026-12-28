// The line Dross adds above a post: a label, or a stand-in for a post it folded.
import { isDark } from "./page";

const CSS = `
/* page.css shows it, so a note without Dross is invisible. */
:host { all: initial; display: none; }
.row {
  --ink: #536471; --edge: #eff3f4; --mark: #a15c00; --hover: rgba(15, 20, 25, .06);
  display: flex; align-items: center; gap: 8px; box-sizing: border-box;
  padding: 10px 16px 0; color: var(--ink);
  font: 13px/18px "TwitterChirp", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.row.dark { --ink: #8b98a5; --edge: #2f3336; --mark: #f0b04f; --hover: rgba(231, 233, 234, .1); }
.row.hidden { padding: 8px 16px; border-bottom: 1px solid var(--edge); }
.mark { flex: none; display: grid; place-items: center; width: 24px; min-height: 28px; margin: 0 -8px; padding: 0; }
.mark::before { content: ""; width: 8px; height: 8px; border-radius: 2px; background: var(--mark); transform: rotate(45deg); }
.why { flex: 1; min-width: 0; overflow-wrap: anywhere; }
button {
  flex: none; min-height: 28px; padding: 4px 10px; border: 0; border-radius: 14px; background: none;
  color: inherit; font: inherit; font-weight: 600; cursor: pointer;
}
button:hover { background: var(--hover); }
button:focus-visible { outline: 2px solid var(--mark); }
button[aria-pressed="true"] { color: var(--mark); }
`;

export interface Action {
  name: string;
  /** Read aloud in place of the name. */
  label?: string;
  pressed?: boolean;
  run(): void;
}

export function createNote(text: string, hidden: boolean, actions: Action[]): HTMLElement {
  const host = document.createElement("dross-note");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = CSS;
  const row = document.createElement("div");
  row.className = `row${hidden ? " hidden" : ""}${isDark() ? " dark" : ""}`;
  if (text) {
    // An app window has no toolbar, so the mark opens the settings too.
    const mark = createButton({ name: "", label: "Dross settings", run: () => void chrome.runtime.sendMessage("settings") });
    mark.className = "mark";
    mark.title = "Dross settings";
    row.append(mark);
  }
  const why = document.createElement("span");
  why.className = "why";
  why.textContent = text;
  row.append(why, ...actions.map(createButton));
  root.append(style, row);
  // A click here must not open the post behind it.
  host.addEventListener("click", (event) => event.stopPropagation());
  return host;
}

function createButton(action: Action): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = action.name;
  if (action.label) button.setAttribute("aria-label", action.label);
  if (action.pressed !== undefined) button.setAttribute("aria-pressed", String(action.pressed));
  button.addEventListener("click", action.run);
  return button;
}
