// Everything Dross knows about X's page. When X changes its markup, fix it here.
//
// X has two sites. The older one names its parts with `data-testid`. The one that replaced it for signed-out visitors in 2026,
// and is reaching everyone else country by country, has other names. Both are read here.
import type { Surface } from "./settings";

/** On the newer site a quoted post has the same mark, inside the post that quotes it. */
export const POST = 'article[data-testid="tweet"], [data-navigation-stop]:not([data-navigation-stop] *)';
/** The text of a post. The newer site gives it an id in lists, and only a language on the post's own page. */
const TEXT = '[data-testid="tweetText"], [id$="-text"], [data-navigation-stop]:not([role="article"]) div[lang]';
const REPLIES = '[data-testid="reply"], [data-engagement-action="reply"]';
const LIKES = '[data-testid="like"], [data-testid="unlike"], [data-engagement-action="like"], [data-engagement-action="unlike"]';

export interface Post {
  id: string;
  /** Lower case, without the @. */
  author: string;
  text: string;
  /** Whether it has nearly as many replies as likes, or more. */
  replyHeavy: boolean;
}

/** `undefined` when any part is missing. A post Dross can't read is a post it leaves alone. */
export function readPost(article: Element): Post | undefined {
  const time = article.querySelector('a[href*="/status/"] time');
  const link = article.getAttribute("data-href") ?? time?.closest("a")?.getAttribute("href") ?? focusedLink(article);
  const match = link?.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/);
  const body = article.querySelector(TEXT);
  if (!match || !body || isQuoted(body, article)) return undefined;
  const text = readText(body).trim();
  return text ? { id: match[2]!, author: match[1]!.toLowerCase(), text, replyHeavy: isReplyHeavy(article) } : undefined;
}

/** Ordinary posts get several likes for each reply. Posts that farm replies get one or two. */
function isReplyHeavy(article: Element): boolean {
  const replies = readCount(article.querySelector(REPLIES)), likes = readCount(article.querySelector(LIKES));
  return replies !== undefined && likes !== undefined && replies >= 20 && likes < replies * 2;
}

/** Reads "258", "1,204", "12K" or "1.2M". X shows nothing for 0. Any other format is unknown and never counts against a post. */
function readCount(button: Element | null): number | undefined {
  const text = button?.textContent?.trim();
  if (text === "") return 0;
  const match = text?.match(/^([\d.,]+)([KM]?)$/);
  if (!match) return undefined;
  if (!match[2]) return Number(match[1]!.replace(/[.,]/g, ""));
  return Number(match[1]!.replace(",", ".")) * (match[2] === "K" ? 1e3 : 1e6);
}

/** X puts a quoted post in a clickable box inside the article, or in an article of its own inside it. */
function isQuoted(body: Element, article: Element): boolean {
  const box = body.closest('[role="link"], article article');
  return box !== null && article.contains(box);
}

function focusedLink(article: Element): string | null {
  return article.querySelector('a[href*="/status/"]')?.getAttribute("href") ?? null;
}

/** X draws emoji as images, with the emoji in `alt`. */
function readText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? "";
  if (node instanceof HTMLImageElement) return node.alt;
  if (node instanceof HTMLBRElement) return "\n";
  // "Show more"
  if (node instanceof HTMLButtonElement) return "";
  let out = "";
  for (const child of node.childNodes) out += readText(child);
  return out;
}

/** The post whose own page is open, if any. */
export function focusedId(): string | undefined {
  return location.pathname.match(/\/status\/(\d+)/)?.[1];
}

/** Whether someone chose to open this post, or it continues the thread they opened. */
export function isOpened(post: Post): boolean {
  const [, author, page] = location.pathname.split("/");
  return post.id === focusedId() || (page === "status" && post.author === author?.toLowerCase());
}

/** What to hide to take a post off the page. X's older site measures a box around each post, so that box stays, empty. */
export function contentOf(article: Element): Element {
  return article.closest('[data-testid="cellInnerDiv"]')?.firstElementChild ?? article;
}

/** The attributes that can change which post an article shows, what it says, or which tab is open. */
export const ATTRIBUTES = ["aria-selected", "href", "data-href", "alt"];

/** Whether a change to the page can matter. Players, timers and counters change all the time, and so do our notes. */
export function matters(change: MutationRecord): boolean {
  if (change.type === "attributes") return change.attributeName === "aria-selected" || (change.target as Element).closest(POST) !== null;
  if (change.type === "characterData") return change.target.parentElement?.closest(TEXT) != null;
  return [...change.addedNodes, ...change.removedNodes].some((node) => node instanceof Element && node.localName !== "dross-note")
    || (change.target as Element).closest?.(TEXT) != null;
}

export function surface(): Surface {
  const path = location.pathname;
  if (path === "/home") {
    // The first tab is For You and the second is Following, in every language.
    const tabs = [...document.querySelectorAll('main [role="tablist"] [role="tab"]')];
    const open = tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
    if (open === 1) return "following";
    return open === 0 || tabs.length === 0 ? "forYou" : "elsewhere";
  }
  if (focusedId()) return "replies";
  return path === "/search" ? "search" : "elsewhere";
}

export function ownHandle(): string | undefined {
  const href = document.querySelector('[data-testid="AppTabBar_Profile_Link"]')?.getAttribute("href");
  return href?.slice(1).toLowerCase();
}

/** Whether X is showing a dark background, whatever the system theme is. */
export function isDark(): boolean {
  const [r = 255, g = 255, b = 255] = (getComputedStyle(document.body).backgroundColor.match(/\d+/g) ?? []).map(Number);
  return r + g + b < 384;
}
