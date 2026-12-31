// Only X's page context exposes text behind "Show more". Read already loaded text by post ID without a network request.
import { ANSWER, ASK } from "./page";

interface Part {
  memoizedProps?: any;
  memoizedState?: any;
  alternate?: Part | null;
  return?: Part | null;
}

/** On the home feed the post can be 64 levels above the text in the React tree. */
const STEPS = 200;
const HOOKS = 30;
const LEAVE = "dross-whole-leave";

function wholeText(body: Element, id: string): unknown {
  const key = Object.keys(body).find((name) => name.startsWith("__reactFiber$"));
  let part = key ? (body as unknown as Record<string, Part>)[key] : undefined;
  for (let step = 0; part && step < STEPS; step++, part = part.return ?? undefined) {
    // React retains two versions. Check the post ID in case the DOM references the older one.
    for (const version of [part, part.alternate]) {
      // The older site passes the post through props, nesting reposts and quotes.
      const post = version?.memoizedProps?.tweet;
      for (const one of [post, post?.retweeted_status, post?.quoted_status]) if (one?.id_str === id) return one.note_tweet?.text;
      // The newer site stores the full text in the rendering component’s hook state.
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
  // Fall back to visible text if X changes its internal layout.
  try { text = wholeText(event.target as Element, (event as CustomEvent).detail); } catch { return; }
  if (typeof text === "string") event.target!.dispatchEvent(new CustomEvent(ANSWER, { detail: text }));
}

document.dispatchEvent(new Event(LEAVE));
document.addEventListener(ASK, answer);
document.addEventListener(LEAVE, () => document.removeEventListener(ASK, answer), { once: true });
