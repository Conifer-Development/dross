// What this tab has seen, used to spot copied posts and repeat authors. It is gone when the tab closes.
import type { Engine } from "./engine";
import type { Post } from "./page";

const LIMIT = 600;
/** X's own checks for coordinated replies also ignore a match of one. */
const COPIES = 3;
const FLAGGED_POSTS = 3;

/** Forgets the oldest entries above the limit, but never one that is still on the page: that would be made again at once. */
export function trim<T>(map: Map<string, T>, limit: number, onPage: ReadonlySet<string>): void {
  if (map.size <= limit) return;
  for (const key of map.keys()) {
    if (!onPage.has(key)) map.delete(key);
    if (map.size <= limit) return;
  }
}

export class Memory {
  /** `copies` holds the ids of posts with nearly the same text, its own too. */
  private readonly seen = new Map<string, { text: string; print: bigint; copies: Set<string> }>();
  private readonly flagged = new Map<string, Set<string>>();

  /** The post whose page is open. X takes it off the page once you scroll far into the replies. */
  private opened: Post | undefined;
  private readonly echoes = new Map<string, { reply: string; opened: string; echo: boolean }>();

  constructor(private readonly engine: Engine) {}

  add(post: Post, focused: boolean): void {
    if (focused) this.opened = post;
    const before = this.seen.get(post.id);
    if (before?.text === post.text) return;
    // "Show more" gives a post new text, so what matched the old text no longer counts.
    for (const id of before?.copies ?? []) if (id !== post.id) this.seen.get(id)?.copies.delete(post.id);
    this.seen.delete(post.id);
    const print = this.engine.fingerprint(post.text);
    const entry = { text: post.text, print, copies: new Set([post.id]) };
    if (print !== 0n) {
      for (const [id, other] of this.seen) {
        if (!this.engine.isCopy(print, other.print)) continue;
        entry.copies.add(id);
        other.copies.add(post.id);
      }
    }
    this.seen.set(post.id, entry);
  }

  /** Call after each look at the page, with the ids on it. */
  tidy(onPage: ReadonlySet<string>): void {
    trim(this.seen, LIMIT, onPage);
    trim(this.echoes, LIMIT, onPage);
  }

  isCopied(post: Post): boolean {
    return (this.seen.get(post.id)?.copies.size ?? 0) >= COPIES;
  }

  /** Whether this reply mostly says the opened post again. */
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

  /** Whether enough of this author's other posts were flagged. */
  isRepeatAuthor(post: Post): boolean {
    const ids = this.flagged.get(post.author);
    return ids !== undefined && ids.size - (ids.has(post.id) ? 1 : 0) >= FLAGGED_POSTS;
  }
}
