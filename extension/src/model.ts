// Measurement scripts import the same decision rules as the extension.

import type { Mode } from "./settings";

export type Verdict = "fine" | "borderline" | "strong";

/** Only Balanced ships as a user setting. The other levels are for measurement. */
export const BALANCED = 1;

/** Cut-offs for relaxed, balanced and strict, chosen by `docs/COMPASS.md`: see docs/MEASUREMENTS.md. */
const FOLD = [1, 0, -0.85];
const REMOVE = [2.5, 2, 1];
/** Below this, the model reads a post as fine, whatever its text asks for. */
const DOUBT = -2;

/** This range covers about 1 post in 5 and 96% of verdicts changed by server review on 24,000 random posts. */
export const UNSURE = { low: -2, high: 4 };

/** Where a second look is sure and where it is likely, in logits. The big model wrongly marks about 1% of good posts above 0.34,
 * 3% above -0.12 and 5% above -0.36. */
const SECOND: Record<Mode, [sure: number, likely: number]> = { remove: [0.34, -0.12], fold: [-0.12, -0.36], label: [-0.36, -0.36] };

/** Scale personal adjustments down by four to match the narrower spread of server scores. */
const CLOSER = 4;

/** As in `combine`, `lean` can bring a post back or mark it, but it never makes a clear case by itself. */
export function secondVerdict(score: number, mode: Mode, lean: number): Verdict {
  const learned = Math.log(score / (1 - score)), moved = learned + lean / CLOSER;
  const [sure, likely] = SECOND[mode];
  if (Math.min(learned, moved) >= sure) return "strong";
  return moved >= likely ? "borderline" : "fine";
}

/** Copies, repeat authors and replies echoing the original require page context. Bits match `CONTEXT`. */
const SEEN = 2 | 4 | 8;
/** Signals that say what a post wants: chatbot leftovers, empty praise, engagement bait, hidden characters, follow trading
 * and question bait. Bits as in `SIGNALS`. */
const ASKS = (1 << 5) | (1 << 7) | (1 << 8) | (1 << 12) | (1 << 13) | (1 << 19);

/**
 * If the model is unavailable or the post is too short, use the rules alone. Lists, emoji and hype words
 * are as common in good posts as in slop, so they only explain a model verdict.
 * Personal marks can restore a post, but removal also requires a confident model verdict.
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
