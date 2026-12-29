// Runs among X's own scripts, which is the only place that can see the whole text of a post X cut at "Show more". X has loaded
// that text already, so nothing is fetched. page.ts asks with the number of a post and gets its text, or no answer.
import { ANSWER, ASK } from "./page";

/** What React keeps for each part of the page. */
interface Part {
  memoizedProps?: any;
  memoizedState?: any;
  alternate?: Part | null;
  return?: Part | null;
}

/** How far to look. On the home feed the post is 64 steps above its text, elsewhere nearer. */
const STEPS = 200;
const HOOKS = 30;
/** Tells an older copy of this script to leave. */
const LEAVE = "dross-whole-leave";

function wholeText(body: Element, id: string): unknown {
  const key = Object.keys(body).find((name) => name.startsWith("__reactFiber$"));
  let part = key ? (body as unknown as Record<string, Part>)[key] : undefined;
  for (let step = 0; part && step < STEPS; step++, part = part.return ?? undefined) {
    // React keeps two versions and the page may hold the older one. The number says whether it is the right post.
    for (const version of [part, part.alternate]) {
      // The older site hands the post down. A repost or quote holds the other post inside.
      const post = version?.memoizedProps?.tweet;
      for (const one of [post, post?.retweeted_status, post?.quoted_status]) if (one?.id_str === id) return one.note_tweet?.text;
      // The newer site keeps it in the state of the part that draws the text.
      let hook = version?.memoizedState;
      for (let i = 0; hook && i < HOOKS; i++, hook = hook.next) {
        const data = hook.memoizedState?.snapshot?.data;
        const text = data?.rest_id === id ? data.note_tweet?.note_tweet_results?.result?.text : undefined;
        if (text) return text;
      }
    }
  }
  return undefined;
}

function answer(event: Event): void {
  let text: unknown;
  // X can change any of this. Then the part on the page has to do.
  try { text = wholeText(event.target as Element, (event as CustomEvent).detail); } catch { return; }
  if (typeof text === "string") event.target!.dispatchEvent(new CustomEvent(ANSWER, { detail: text }));
}

document.dispatchEvent(new Event(LEAVE));
document.addEventListener(ASK, answer);
document.addEventListener(LEAVE, () => document.removeEventListener(ASK, answer), { once: true });
