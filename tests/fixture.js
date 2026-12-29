// Draws posts with the parts of X's markup that Dross reads, for its older site and its newer one. Every post here is made up.
const column = document.querySelector("main");
const make = (tag, attributes = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};

/** `named` makes the newer site say whose browser it is, as the older one does. `newer` picks the markup X moved signed-out visitors to in 2026. */
window.fixture = { opened: 0, newer: false, named: false };
const POSTS = 'article[data-testid="tweet"]:not(article article), li > div > [data-navigation-stop]';
const PROFILE = document.querySelector("header").innerHTML;

/** `[fire]` in a post becomes an image, the way X draws emoji. */
function body(text) {
  const parts = text.split(/(\[fire\])/).map((part) => (part === "[fire]" ? make("img", { alt: "🔥" }) : make("span", {}, part)));
  return make("div", { "data-testid": "tweetText", lang: "en" }, ...parts);
}

/** Keeps the whole text of a post where React does on each site, as far above its text as on X. `held` is the post it says it is. */
function hold(node, whole, held) {
  const note = { is_expandable: true };
  const older = { memoizedProps: { tweet: { id_str: held, note_tweet: { ...note, text: whole } } } };
  const newer = { memoizedState: { memoizedState: null, next: { memoizedState: { snapshot: { data: { rest_id: held, note_tweet: { ...note, note_tweet_results: { result: { text: whole } } } } } }, next: null } } };
  let part = fixture.newer ? newer : older;
  for (let step = fixture.newer ? 9 : 64; step > 0; step--) part = { memoizedProps: step % 2 ? null : "text", return: part };
  node.__reactFiber$fixture = part;
}

function article({ id, author, text, quote, more, whole, held = id, locked, replies = "3", likes = "41" }) {
  const time = make("a", { role: "link", href: `/${author}/status/${id}` }, make("time", { datetime: "2026-12-26" }, "1h"));
  const node = make("article", { "data-testid": "tweet", role: "article", tabindex: "0" },
    make("div", { "data-testid": "User-Name" }, make("a", { href: `/${author}` }, `@${author}`), ...(locked ? [make("i", { "data-testid": "icon-lock" })] : []), time));
  if (text) node.append(body(text));
  if (more) node.append(make("button", { "data-testid": "tweet-text-show-more-link" }, "Show more"));
  if (whole) hold(node.querySelector('[data-testid="tweetText"]'), whole, held);
  if (quote) node.append(make("div", { role: "link", tabindex: "0" }, make("a", { role: "link", href: "/quoted/status/999" }, make("time", {}, "2h")), body(quote)));
  node.append(make("div", { role: "group" }, make("button", { "data-testid": "reply" }, replies),
    make("button", { "data-testid": "retweet", ...(locked && { "aria-disabled": "true" }) }, "2"), make("button", { "data-testid": "like" }, likes)));
  return node;
}

/** The newer site: emoji are text, a quote is an article of its own, and the post you opened has neither an address nor ids. */
function newerArticle({ id, author, text, quote, more, whole, held = id, locked, replies = "3", likes = "41" }) {
  const opened = location.pathname.endsWith(`/status/${id}`);
  const words = (value, attributes) => make("span", attributes, make("span", {}, value.replaceAll("[fire]", "🔥")));
  const count = (name, value) => make("div", { "data-engagement-action": name }, make("button", name === "retweet" && locked ? { disabled: "" } : {}, make("span", {}, value)));
  const inner = make("article", {}, make("div", { class: "author" }, make("a", { href: `/${author}` }, `@${author}`), make("a", { href: `/${author}/status/${id}` }, "1h")));
  if (text) {
    const box = make("div", { lang: "en", class: "words" }, opened ? words(text, {}).firstChild : words(text, { id: `_r_${id}_-text` }));
    if (more) box.append(" ", make("button", { lang: "en" }, "Show more"));
    if (whole) hold(box.firstChild, whole, held);
    inner.append(box);
  }
  if (quote) inner.append(make("div", { "data-navigation-stop": "" }, make("article", {}, make("div", { lang: "en", class: "words" }, make("span", {}, quote)))));
  inner.append(make("div", { role: "group" }, count("reply", replies), count("retweet", "2"), count("like", likes)));
  if (opened) return make("div", { "data-navigation-stop": "", tabindex: "-1" }, inner);
  const link = make("a", { href: `/${author}/status/${id}`, "aria-hidden": "true" });
  return make("div", { role: "article", tabindex: "0", "data-navigation-stop": "", "data-href": `/${author}/status/${id}` }, link, inner);
}

fixture.articles = () => [...document.querySelectorAll(POSTS)];

function cell(post) {
  const node = fixture.newer ? make("li", {}, make("div", {}, newerArticle(post)))
    : make("div", { "data-testid": "cellInnerDiv" }, make("div", {}, article(post)));
  const outer = node.querySelector('article[data-testid="tweet"]:not(article article), [data-navigation-stop]');
  if (post.unknown) outer.querySelector('[data-testid="retweet"], [data-engagement-action="retweet"]').remove();
  if (post.picture) outer.append(make("div", { "data-testid": "tweetPhoto" }, make("img")));
  if (post.quoteAuthor) {
    const makeQuote = fixture.newer ? newerArticle : article;
    const quote = makeQuote({ id: "998", author: post.quoteAuthor, text: post.quote, locked: post.quoteLocked });
    outer.querySelector('[data-navigation-stop], div[role="link"]').replaceWith(quote);
  }
  node.addEventListener("click", () => fixture.opened++);
  return node;
}

/** Adds a post below the others, as X does while you scroll. */
fixture.add = (post) => fixture.articles().at(-1).closest('li, [data-testid="cellInnerDiv"]').after(cell(post));

/** Shows a page of posts without loading a new document, as X does. */
fixture.show = ({ path = "/home", tab = 0, posts }) => {
  history.pushState({}, "", path);
  document.querySelector("header").innerHTML = fixture.newer && !fixture.named ? "" : PROFILE;
  const tabs = ["For you", "Following"].map((name, i) => make("div", { role: "tab", "aria-selected": String(i === tab) }, name));
  const cells = posts.map(cell);
  column.replaceChildren(...(path === "/home" ? [make("div", { role: "tablist" }, ...tabs)] : []), make("section", {}, ...(fixture.newer ? [make("ul", {}, ...cells)] : cells)));
};

fixture.selectTab = (tab) => {
  document.querySelectorAll('[role="tab"]').forEach((node, i) => node.setAttribute("aria-selected", String(i === tab)));
};

/** X reuses an article for another post while you scroll. */
fixture.recycle = (index, { id, author, text }) => {
  const node = fixture.articles()[index];
  if (fixture.newer) return node.replaceChildren(...newerArticle({ id, author, text }).childNodes), node.setAttribute("data-href", `/${author}/status/${id}`);
  node.querySelector("time").closest("a").setAttribute("href", `/${author}/status/${id}`);
  node.querySelector('[data-testid="tweetText"]').replaceWith(body(text));
};

/** What a person sees: for each post, whether it is visible and what Dross wrote above it. */
fixture.read = () => fixture.articles().map((node) => {
  const note = node.previousElementSibling;
  const root = note?.localName === "dross-note" && note.getClientRects().length ? note.shadowRoot : undefined;
  return {
    visible: node.getClientRects().length > 0,
    note: root?.querySelector(".why").textContent ?? null,
    buttons: [...(root?.querySelectorAll("button:not(.mark)") ?? [])].map((b) => b.textContent),
  };
});

fixture.press = (index, name) => {
  const root = fixture.articles()[index].previousElementSibling.shadowRoot;
  [...root.querySelectorAll("button")].find((b) => (b.textContent || b.ariaLabel) === name).click();
};

/** Whether each post has the button that marks it as slop, and presses one. */
const markOf = (node) => node.querySelector("dross-mark")?.shadowRoot.querySelector("button");
fixture.markable = () => fixture.articles().map((node) => markOf(node)?.getClientRects().length > 0);
fixture.mark = (index) => markOf(fixture.articles()[index]).click();

/** Leaves the page as an older Dross would that was stopped before it could tidy up. */
fixture.leaveBehind = (page) => { sessionStorage.leftover = JSON.stringify({ page, newer: fixture.newer }); location.reload(); };
if (sessionStorage.leftover) {
  const { page, newer } = JSON.parse(sessionStorage.leftover);
  sessionStorage.removeItem("leftover");
  fixture.newer = newer;
  fixture.show(page);
  const [first] = fixture.articles();
  first.setAttribute("data-dross-hidden", "");
  first.before(make("dross-note"));
}
