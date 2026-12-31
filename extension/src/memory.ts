// Per-tab history for copy and author detection expires when the tab closes.
import type { Engine } from "./engine";
import type { Post } from "./page";

const LIMIT = 600;
/** X's own checks for coordinated replies also ignore a match of one. */
const COPIES = 3;
const FLAGGED_POSTS = 3;

/** Evict the oldest entries first, skipping posts still on the page to avoid recreating them on the next scan. */
export function trim<T>(map: Map<string, T>, limit: number, onPage: ReadonlySet<string>): void {
  if (map.size <= limit) return;
  for (const key of map.keys()) {
    if (!onPage.has(key)) map.delete(key);
    if (map.size <= limit) return;
  }
}

/** Truncate by UTF-16 code units without splitting surrogate pairs. */
export function cut(text: string, most: number): string {
  return text.slice(0, most).replace(/[\ud800-\udbff]$/, "");
}

const keyOf = (post: Post) => `${post.id}|${post.text}`;

export class Memory {
  /** By id and text, because X can show a post cut short in one place and whole in another. `copies` holds the ids of posts
   *  with nearly the same text, its own too. */
  private readonly seen = new Map<string, { id: string; print: bigint; copies: Set<string> }>();
  private readonly history = new Map<string, Post>();
  private readonly flagged = new Map<string, Set<string>>();

  /** The post whose page is open. X takes it off the page once you scroll far into the replies. */
  private opened: Post | undefined;
  private readonly echoes = new Map<string, { reply: string; opened: string; echo: boolean }>();

  constructor(private readonly engine: Engine) {}

  add(post: Post, focused: boolean): void {
    if (focused) this.opened = post;
    if (this.seen.has(keyOf(post))) return;
    const print = this.engine.fingerprint(post.text);
    const entry = { id: post.id, print, copies: new Set([post.id]) };
    if (print !== 0n) {
      for (const other of this.seen.values()) {
        if (!this.engine.isCopy(print, other.print)) continue;
        entry.copies.add(other.id);
        other.copies.add(post.id);
      }
    }
    this.seen.set(keyOf(post), entry);
  }

  /** Retain context only while enabled. Replace recycled entries and exclude all posts from known locked accounts. */
  record(post: Post, eligible: boolean): void {
    if (!post.open) for (const other of this.history.values()) if (other.author === post.author) this.history.delete(other.id);
    if (!eligible) this.history.delete(post.id);
    else this.history.set(post.id, post);
    if (this.history.size > LIMIT) this.history.delete(this.history.keys().next().value!);
  }

  forgetHistory(): void {
    this.history.clear();
  }

  /** X's post numbers are chronological, but too large for a JS number. */
  earlier(post: Post): Post[] {
    return [...this.history.values()].filter((other) => other.author === post.author && BigInt(other.id) < BigInt(post.id))
      .sort((a, b) => BigInt(a.id) > BigInt(b.id) ? -1 : 1).slice(0, 5);
  }

  tidy(posts: Post[]): void {
    trim(this.seen, LIMIT, new Set(posts.map(keyOf)));
    trim(this.echoes, LIMIT, new Set(posts.map(({ id }) => id)));
  }

  isCopied(post: Post): boolean {
    return (this.seen.get(keyOf(post))?.copies.size ?? 0) >= COPIES;
  }

  isEcho(post: Post, focused: string | undefined): boolean {
    if (!this.opened || this.opened.id !== focused || post.author === this.opened.author) return false;
    const before = this.echoes.get(post.id);
    if (before?.reply === post.text && before.opened === this.opened.text) return before.echo;
    const echo = this.engine.echoes(post.text, this.opened.text);
    this.echoes.set(post.id, { reply: post.text, opened: this.opened.text, echo });
    return echo;
  }

  flag(post: Post): void {
    const ids = this.flagged.get(post.author) ?? new Set();
    ids.add(post.id);
    this.flagged.set(post.author, ids);
  }

  /** A second look can clear a post that was flagged before. */
  unflag(post: Post): void {
    this.flagged.get(post.author)?.delete(post.id);
  }

  /** Whether enough of this author's other posts were flagged. */
  isRepeatAuthor(post: Post): boolean {
    const ids = this.flagged.get(post.author);
    return ids !== undefined && ids.size - (ids.has(post.id) ? 1 : 0) >= FLAGGED_POSTS;
  }
}
