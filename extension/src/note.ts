// What Dross adds to a post: a line above it that says why it is marked, or stands in for it when it is folded, and a button
// in its own row of buttons that marks it as slop.
import { isDark } from "./page";

const BASE = `
/* page.css shows it, so a note or button without Dross is invisible. */
:host { all: initial; display: none; }
.light { --paper: #fff; --ink: #536471; --strong: #0f1419; --edge: #eff3f4; --mark: #00699a; --tint: rgba(0, 105, 154, .1); --hover: rgba(15, 20, 25, .06); }
.dark { --paper: #0f1419; --ink: #8b98a5; --strong: #e7e9ea; --edge: #2f3336; --mark: #3bbbee; --tint: rgba(59, 187, 238, .16); --hover: rgba(231, 233, 234, .1); }
button { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid var(--mark); }
`;
const NOTE = `${BASE}
.note {
  box-sizing: border-box; padding: 10px 16px 0; color: var(--ink);
  font: 13px/18px "TwitterChirp", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.note.folded { padding: 8px 16px; border-bottom: 1px solid var(--edge); }
.row { display: flex; align-items: center; gap: 4px; }
.mark { flex: none; display: grid; place-items: center; width: 24px; min-height: 28px; margin: 0 0 0 -8px; padding: 0; }
.mark::before { content: ""; width: 8px; height: 8px; border-radius: 2px; background: var(--mark); transform: rotate(45deg); }
.why { flex: 1; min-width: 0; margin-right: 8px; overflow-wrap: anywhere; }
.row button:not(.mark), .question button { flex: none; min-height: 28px; padding: 4px 10px; border-radius: 14px; font-weight: 600; }
.row button:not(.mark):hover, .question button:hover { background: var(--hover); }
.question { margin: 6px 0 4px; padding: 12px; border-radius: 12px; background: var(--tint); color: var(--strong); }
.question p { max-width: 60ch; margin: 0 0 8px; }
.question button:first-of-type, .question button:first-of-type:hover { margin-right: 4px; background: var(--strong); color: var(--paper); }
`;
const BUTTON = `${BASE}
button { display: grid; place-items: center; width: 34px; height: 34px; margin: -7px 0; padding: 0; border-radius: 50%; color: var(--ink); }
button:hover { background: var(--tint); color: var(--mark); }
svg { width: 19px; height: 19px; }
`;
/** The tilted square of a note, with a bar in it: take this away. */
const ICON = "M12 3.2 20.8 12 12 20.8 3.2 12ZM8.5 12h7";

export interface Action {
  name: string;
  /** Read aloud in place of the name. */
  label?: string;
  run(): void;
}

export interface Note {
  text: string;
  folded: boolean;
  actions: Action[];
  /** Something to decide once, below the line. */
  question?: { text: string; actions: Action[] };
}

export function createNote({ text, folded, actions, question }: Note): HTMLElement {
  const note = make("div", `note ${theme()}${folded ? " folded" : ""}`);
  const row = make("div", "row");
  // An app window has no toolbar, so the mark opens the settings too.
  const mark = createAction({ name: "", label: "Dross settings", run: () => void chrome.runtime.sendMessage("settings") });
  mark.className = "mark";
  mark.title = "Dross settings";
  row.append(mark, make("span", "why", text), ...actions.map(createAction));
  note.append(row);
  if (question) {
    const box = make("div", "question");
    box.append(make("p", "", question.text), ...question.actions.map(createAction));
    note.append(box);
  }
  return host("dross-note", NOTE, note);
}

/** The button that marks a post as slop. */
export function createButton(run: () => void): HTMLElement {
  const button = createAction({ name: "", label: "Mark as slop", run });
  button.title = "Mark as slop";
  button.className = theme();
  const [svg, path] = [document.createElementNS(SVG, "svg"), document.createElementNS(SVG, "path")];
  for (const [name, value] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "aria-hidden": "true" })) svg.setAttribute(name, value);
  for (const [name, value] of Object.entries({ d: ICON, "stroke-width": "1.8", "stroke-linejoin": "round", "stroke-linecap": "round" })) path.setAttribute(name, value);
  svg.append(path);
  button.append(svg);
  return host("dross-mark", BUTTON, button);
}

const SVG = "http://www.w3.org/2000/svg";
const theme = () => (isDark() ? "dark" : "light");

function host(name: string, css: string, content: HTMLElement): HTMLElement {
  const host = document.createElement(name);
  const style = document.createElement("style");
  style.textContent = css;
  host.attachShadow({ mode: "open" }).append(style, content);
  // A click here must not open the post behind it.
  host.addEventListener("click", (event) => event.stopPropagation());
  return host;
}

function make(tag: string, className = "", text = ""): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

function createAction({ name, label, run }: Action): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = name;
  if (label) button.setAttribute("aria-label", label);
  button.addEventListener("click", run);
  return button;
}
