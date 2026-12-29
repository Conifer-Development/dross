// Everything Dross knows about X's page. When X changes its markup, fix it here.
//
// X has two sites. The older one names its parts with `data-testid`. The one that replaced it for signed-out visitors in 2026,
// and is reaching everyone else country by country, has other names. Both are read here.
import type { Surface } from "./settings";

/** On the newer site a quoted post has the same mark, inside the post that quotes it. */
export const POST = 'article[data-testid="tweet"]:not(article article), [data-navigation-stop]:not([data-navigation-stop] *)';
/** The text of a post. The newer site gives it an id in lists, and only a language on the post's own page. */
const TEXT = '[data-testid="tweetText"], [id$="-text"], [data-navigation-stop]:not([role="article"]) div[lang]';
const REPLIES = '[data-testid="reply"], [data-engagement-action="reply"]';
const LIKES = '[data-testid="like"], [data-testid="unlike"], [data-engagement-action="like"], [data-engagement-action="unlike"]';
/** X shows a lock beside the name of an account only its followers can read, and nobody can repost it. */
const LOCK = '[data-testid="icon-lock"]';
const REPOST = '[data-testid="retweet"], [data-testid="unretweet"], [data-engagement-action="retweet"], [data-engagement-action="unretweet"]';
const SHOW_MORE = '[data-testid="tweet-text-show-more-link"]';
/** How page.ts asks whole.ts for a text, and hears back. Events reach the other script at once. */
export const ASK = "dross-whole", ANSWER = "dross-whole-text";
/** Everything in a post whose words or numbers Dross uses. */
const READ = `${TEXT}, ${REPLIES}, ${LIKES}`;

export interface Post {
  id: string;
  /** Lower case, without the @. */
  author: string;
  text: string;
  /** Whether it has nearly as many replies as likes, or more. */
  replyHeavy: boolean;
  /** Whether anyone can read it. When Dross can't tell, no. */
  open: boolean;
}

/** `undefined` when any part is missing. A post Dross can't read is a post it leaves alone. */
export function readPost(article: Element): Post | undefined {
  if (inMessages(article)) return undefined;
  const match = addressOf(article)?.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/);
  const body = article.querySelector(TEXT);
  if (!match || !body || isQuoted(body, article)) return undefined;
  const shown = readText(body).trim();
  const whole = readWhole(article, body, match[2]!);
  // X shows some posts translated and keeps the original. Then the part on the page is the one people read.
  const text = whole && letters(whole).startsWith(letters(shown).slice(0, 20)) ? whole : shown;
  return text ? { id: match[2]!, author: match[1]!.toLowerCase(), text, replyHeavy: isReplyHeavy(article), open: isOpen(article) } : undefined;
}

const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "");

/** Whole texts by post. Kept, so that a post reads the same after someone presses "Show more". */
const wholes = new Map<string, string>();
const WHOLES = 1000;

/** The whole text of a post X cut short, if whole.ts finds it. Without the short links, which X shows as something else. */
function readWhole(article: Element, body: Element, id: string): string | undefined {
  const known = wholes.get(id);
  if (known) return known;
  // The newer site puts the button beside the text, in the box that has the language.
  const cut = [...article.querySelectorAll(SHOW_MORE)].some((button) => !isQuoted(button, article)) || body.closest("div[lang]")?.querySelector("button");
  if (!cut) return undefined;
  let whole: string | undefined;
  const hear = (event: Event) => { whole = String((event as CustomEvent).detail).replace(/\s*https?:\/\/t\.co\/\w+/g, "").trim(); };
  body.addEventListener(ANSWER, hear);
  body.dispatchEvent(new CustomEvent(ASK, { bubbles: true, detail: id }));
  body.removeEventListener(ANSWER, hear);
  if (!whole) return undefined;
  if (wholes.size >= WHOLES) wholes.delete(wholes.keys().next().value!);
  wholes.set(id, whole);
  return whole;
}

function isOpen(article: Element): boolean {
  const own = (selector: string) => [...article.querySelectorAll(selector)].find((part) => !isQuoted(part, article));
  const repost = own(REPOST);
  if (own(LOCK) || !repost) return false;
  const button = repost.closest("button") ?? repost.querySelector("button");
  return !!button && article.contains(button) && !button.closest(':disabled, [aria-disabled="true"]') && !repost.closest('[aria-disabled="true"]');
}

/** A post embedded in a conversation isn't part of the feed. */
function inMessages(article: Element): boolean {
  return /^\/(?:i\/)?(?:messages|chat)(?:\/|$)/i.test(location.pathname)
    || !!article.closest('[data-testid="DMDrawer"], [data-testid="conversation"], [data-testid="messageEntry"]');
}

const QUOTE = 'div[role="link"], article article, [data-navigation-stop] [data-navigation-stop]';

/** A quote must have its own working repost button. Most quote cards don't. */
export function surroundings(article: Element): { quote?: Post; pictures?: number } {
  const box = article.querySelector(QUOTE);
  const quote = box ? readPost(box.querySelector("article") ?? box) : undefined;
  const photos = article.querySelectorAll('[data-testid="tweetPhoto"] img, img[src*="pbs.twimg.com/media/"]');
  const count = [...photos].filter((photo) => !isQuoted(photo, article)).length;
  return { quote: quote?.open ? quote : undefined, pictures: count ? Math.min(4, count) : undefined };
}

/** Puts Dross's button at the end of the post's own row: reply, repost, like. */
export function placeButton(article: Element, button: HTMLElement): void {
  const replies = [...article.querySelectorAll(REPLIES)].find((part) => !isQuoted(part, article));
  // The newer site's row already reaches past the text, so its last icon lines up. On the older site the button has to.
  if (replies?.matches('[data-testid="reply"]')) button.style.marginRight = "-8px";
  replies?.closest('[role="group"]')?.append(button);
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
function isQuoted(part: Element, article: Element): boolean {
  const box = part.closest(QUOTE);
  return box !== null && box !== article && article.contains(box);
}

/** The post's own address. A quoted post has one too, which would name the wrong author. */
function addressOf(article: Element): string | null | undefined {
  const links = [...article.querySelectorAll('a[href*="/status/"]')].filter((link) => !isQuoted(link, article));
  return article.getAttribute("data-href") ?? (links.find((link) => link.querySelector("time")) ?? links[0])?.getAttribute("href");
}

/** X draws emoji as images, with the emoji in `alt`. */
function readText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? "";
  if (node instanceof HTMLImageElement) return node.alt;
  if (node instanceof HTMLBRElement) return "\n";
  // "Show more"
  if (node instanceof HTMLButtonElement || (node instanceof Element && node.matches(QUOTE))) return "";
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
  const cell = article.closest('[data-testid="cellInnerDiv"]');
  return [...cell?.children ?? []].find((child) => child.contains(article)) ?? article;
}

/** The attributes that can change which post an article shows, whether it is one, what it says, or which tab is open. */
export const ATTRIBUTES = ["aria-selected", "data-testid", "data-navigation-stop", "data-href", "href", "alt", "disabled", "aria-disabled", "data-engagement-action"];

/** Whether a change to the page can matter. Players and timers change all the time, and so do our notes. */
export function matters(change: MutationRecord): boolean {
  if (change.type === "attributes") {
    return !["href", "alt"].includes(change.attributeName!) || (change.target as Element).closest(POST) !== null;
  }
  if (change.type === "characterData") return change.target.parentElement?.closest(READ) != null;
  return [...change.addedNodes, ...change.removedNodes].some((node) => node instanceof Element && !node.localName.startsWith("dross-"))
    || (change.target as Element).closest?.(READ) != null;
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

/** Whether X says which tab of the home page is open. `surface` takes For You when it can't tell, which is fine for reading. */
export function knowsTab(): boolean {
  return location.pathname !== "/home" || document.querySelector('main [role="tablist"] [role="tab"][aria-selected="true"]') !== null;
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
