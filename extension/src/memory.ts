// What this tab has seen, used to spot copied posts and repeat authors. It is gone when the tab closes.
import type { Engine } from "./engine";
import type { Post } from "./page";

const LIMIT = 600;
/** X's own checks for coordinated replies also ignore a match of one. */
const COPIES = 3;
const FLAGGED_POSTS = 3;

export class Memory {
  private readonly seen = new Map<string, { print: bigint; copies: Set<string> }>();
  private readonly flagged = new Map<string, Set<string>>();

  constructor(private readonly engine: Engine) {}

  add(post: Post): void {
    if (this.seen.has(post.id)) return;
    const print = this.engine.fingerprint(post.text);
    const entry = { print, copies: new Set([post.id]) };
    if (print !== 0n) {
      for (const [id, other] of this.seen) {
        if (!this.engine.isCopy(print, other.print)) continue;
        entry.copies.add(id);
        other.copies.add(post.id);
      }
    }
    this.seen.set(post.id, entry);
    if (this.seen.size > LIMIT) this.seen.delete(this.seen.keys().next().value!);
  }

  isCopied(post: Post): boolean {
    return (this.seen.get(post.id)?.copies.size ?? 0) >= COPIES;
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
