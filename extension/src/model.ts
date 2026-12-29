// How the learned model and the engine's signals decide together. Scripts in `tools/` run this same file, so what is
// measured is what ships.

import type { Mode } from "./settings";

export type Verdict = "fine" | "borderline" | "strong";

/** The one strictness people get. The others are for measuring. Marks fit it to a person instead. */
export const BALANCED = 1;

/** Cut-offs for relaxed, balanced and strict, chosen by `docs/COMPASS.md`: see docs/MEASUREMENTS.md. */
const FOLD = [1, 0, -0.85];
const REMOVE = [2.5, 2, 1];
/** Below this, the model reads a post as fine, whatever its text asks for. */
const DOUBT = -2;

/** Where the model on the device is unsure, in its own units: about 1 post in 5. On 24,000 random posts, 96% of the decisions
 * a second look would change lie here. */
export const UNSURE = { low: -2, high: 4 };

/** Where a second look is sure and where it is likely, in logits. The big model wrongly marks about 1% of good posts above 0.34,
 * 3% above -0.12 and 5% above -0.36. */
const SECOND: Record<Mode, [sure: number, likely: number]> = { remove: [0.34, -0.12], fold: [-0.12, -0.36], label: [-0.36, -0.36] };

/** The big model's scores lie about four times closer together, so a person's marks count for a quarter as much. */
const CLOSER = 4;

/** As in `combine`, `lean` can bring a post back or mark it, but it never makes a clear case by itself. */
export function secondVerdict(score: number, mode: Mode, lean: number): Verdict {
  const learned = Math.log(score / (1 - score)), moved = learned + lean / CLOSER;
  const [sure, likely] = SECOND[mode];
  if (Math.min(learned, moved) >= sure) return "strong";
  return moved >= likely ? "borderline" : "fine";
}

/** Page facts the model can't know: a copy, the same author again, a reply that says the post back. Bits as in `CONTEXT`. */
const SEEN = 2 | 4 | 8;
/** Signals that say what a post wants: chatbot leftovers, empty praise, engagement bait, hidden characters, follow trading
 * and question bait. Bits as in `SIGNALS`. */
const ASKS = (1 << 5) | (1 << 7) | (1 << 8) | (1 << 12) | (1 << 13) | (1 << 19);

/**
 * `rules` is what the signals say together. `learned` is missing when the post is too short for the model, or the model
 * couldn't run: then the signals decide alone. Otherwise the model decides, and the other signals only say why. Lists, emoji
 * and hype words are as common in good posts as in slop.
 *
 * `lean` is how far a person's own marks move the score. It can bring any post back, but it never makes a clear case by itself:
 * a post only leaves the page when the model alone is sure too.
 */
export function combine(rules: Verdict, learned: number | undefined, level: number, context: number, signals: number, lean = 0): Verdict {
  if (learned === undefined) return rules;
  const sure = Math.min(learned, learned + lean);
  if (sure >= REMOVE[level]!) return "strong";
  const likely = learned + lean >= FOLD[level]!;
  const seen = (context & SEEN) !== 0;
  if (rules !== "fine" && (seen || (signals & ASKS) !== 0)) {
    if (sure >= FOLD[level]!) return "strong";
    if (seen) return rules;
    if (sure >= DOUBT) return "borderline";
  }
  return likely ? "borderline" : "fine";
}
