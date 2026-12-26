// Draws posts with the parts of X's markup that Dross reads. Every post here is made up.
const column = document.querySelector("main");
const make = (tag, attributes = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};

window.fixture = { opened: 0 };

/** `[fire]` in a post becomes an image, the way X draws emoji. */
function body(text) {
  const parts = text.split(/(\[fire\])/).map((part) => (part === "[fire]" ? make("img", { alt: "🔥" }) : make("span", {}, part)));
  return make("div", { "data-testid": "tweetText", lang: "en" }, ...parts);
}

function article({ id, author, text, quote }) {
  const time = make("a", { href: `/${author}/status/${id}` }, make("time", { datetime: "2026-12-26" }, "1h"));
  const node = make("article", { "data-testid": "tweet", role: "article", tabindex: "0" },
    make("div", { "data-testid": "User-Name" }, make("a", { href: `/${author}` }, `@${author}`), time));
  if (text) node.append(body(text));
  if (quote) node.append(make("div", { role: "link", tabindex: "0" }, body(quote)));
  return node;
}

/** Shows a page of posts without loading a new document, as X does. */
fixture.show = ({ path = "/home", tab = 0, posts }) => {
  history.pushState({}, "", path);
  const tabs = ["For you", "Following"].map((name, i) => make("div", { role: "tab", "aria-selected": String(i === tab) }, name));
  const cells = posts.map((post) => {
    const cell = make("div", { "data-testid": "cellInnerDiv" }, make("div", {}, article(post)));
    cell.addEventListener("click", () => fixture.opened++);
    return cell;
  });
  column.replaceChildren(...(path === "/home" ? [make("div", { role: "tablist" }, ...tabs)] : []), make("section", {}, ...cells));
};

fixture.selectTab = (tab) => {
  document.querySelectorAll('[role="tab"]').forEach((node, i) => node.setAttribute("aria-selected", String(i === tab)));
};

/** X reuses an article for another post while you scroll. */
fixture.recycle = (index, { id, author, text }) => {
  const node = document.querySelectorAll("article")[index];
  node.querySelector("time").closest("a").setAttribute("href", `/${author}/status/${id}`);
  node.querySelector('[data-testid="tweetText"]').replaceWith(body(text));
};

/** What a person sees: for each post, whether it is visible and what Dross wrote above it. */
fixture.read = () => [...document.querySelectorAll("article")].map((node) => {
  const note = node.previousElementSibling;
  const root = note?.localName === "dross-note" ? note.shadowRoot : undefined;
  return {
    visible: node.getClientRects().length > 0,
    note: root?.querySelector(".why").textContent ?? null,
    buttons: [...(root?.querySelectorAll("button") ?? [])].map((b) => b.textContent + (b.ariaPressed === "true" ? "*" : "")),
  };
});

fixture.press = (index, name) => {
  const root = document.querySelectorAll("article")[index].previousElementSibling.shadowRoot;
  [...root.querySelectorAll("button")].find((b) => b.textContent === name).click();
};
