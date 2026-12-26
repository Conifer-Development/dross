// Everything Dross knows about X's page. When X changes its markup, fix it here.
import type { Surface } from "./settings";

export const POST = 'article[data-testid="tweet"]';

export interface Post {
  id: string;
  /** Lower case, without the @. */
  author: string;
  text: string;
}

/** `undefined` when any part is missing. A post Dross can't read is a post it leaves alone. */
export function readPost(article: Element): Post | undefined {
  const time = article.querySelector('a[href*="/status/"] time');
  const link = time?.closest("a")?.getAttribute("href") ?? focusedLink(article);
  const match = link?.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/);
  const body = article.querySelector('[data-testid="tweetText"]');
  if (!match || !body || isQuoted(body, article)) return undefined;
  const text = readText(body).trim();
  return text ? { id: match[2]!, author: match[1]!.toLowerCase(), text } : undefined;
}

/** X puts the text of a quoted post in a clickable box inside the article. */
function isQuoted(body: Element, article: Element): boolean {
  const box = body.closest('[role="link"]');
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
  return page === "status" && (post.id === focusedId() || post.author === author?.toLowerCase());
}

export function surface(): Surface {
  const path = location.pathname;
  if (path === "/home") {
    // The first tab is For You and the second is Following, in every language.
    const tabs = [...document.querySelectorAll('[data-testid="primaryColumn"] [role="tablist"] [role="tab"]')];
    const open = tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
    if (open === 1) return "following";
    return open > 1 ? "elsewhere" : "forYou";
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
