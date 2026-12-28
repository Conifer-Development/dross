// How the learned model and the engine's signals decide together. Scripts in `tools/` run this same file, so what is
// measured is what ships.

export type Verdict = "fine" | "borderline" | "strong";

/** Cut-offs for relaxed, balanced and strict, chosen on posts the model had not learned from: see docs/MEASUREMENTS.md. */
const FOLD = [-0.85, -1.5, -2];
const REMOVE = [0.7, 0, -0.85];
/** Below this, the model reads a post as fine, so signals in its text alone don't count. */
const DOUBT = -2;

/**
 * `rules` is what the signals say. `seen` is whether any of them came from the page, such as copies in the same thread, which
 * the model can't know about. `learned` is missing when the post is too short for the model, or the model couldn't run:
 * then the signals decide alone.
 */
export function combine(rules: Verdict, learned: number | undefined, level: number, seen: boolean): Verdict {
  if (learned === undefined) return rules;
  if (learned >= REMOVE[level]!) return "strong";
  const likely = learned >= FOLD[level]!;
  if (rules === "fine") return likely ? "borderline" : "fine";
  if (likely) return "strong";
  if (seen) return rules;
  return learned >= DOUBT ? "borderline" : "fine";
}
