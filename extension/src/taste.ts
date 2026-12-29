// Learns what one person calls slop from the posts they marked. The model stays as it is. Marks move its score for posts of the
// same kind, within two limits. Few ordinary posts may change sides. And what it learned must hold for marks it left out,
// because marks that have nothing in common teach nothing, and acting on them would hide good posts: see docs/MEASUREMENTS.md.
import { STEPS } from "./network.ts";

export interface Lesson {
  vector: number[];
  score: number;
  slop: boolean;
}

/** What the marks come to: how far a kind of post moves up or down. */
export interface Taste {
  weights: number[];
  start: number;
  /** How much of a move towards slop, and away from it, counts: 0 to 1. */
  up: number;
  down: number;
}

/** How strongly one mark counts. */
const TRUST = 20;
/** Added to how much ordinary posts vary, so that no single direction counts endlessly. */
const EVEN = 0.03;
/** Of the ordinary posts that read as fine, this share may turn into slop, and the other way round. */
const MOST_UP = 0.02;
const MOST_DOWN = 0.05;
/** What it learned from the other marks must be right about this share of those it left out, and about two at least. */
const HOLDS = 0.25;
const FEWEST = 2;
/** It leaves out one in this many at a time. */
const PARTS = 10;
/** The newest marks that count. More would take seconds to learn. */
export const MOST_LESSONS = 300;

/** How far each mark on an author moves the score of their other posts, and how many marks count. Of posts that read as slop,
 * twice as many were slop when the author had been marked for another one, and half as many when that was a wrong call. */
const AUTHOR = 0.8;
const MOST_AUTHOR = 2;

/** `balance` is how many posts by the author were marked as slop, less those marked as not slop. */
export function leanOfAuthor(balance: number): number {
  return AUTHOR * Math.max(-MOST_AUTHOR, Math.min(MOST_AUTHOR, balance));
}

/** How far the taste moves a post's score. Above 0 is towards slop. */
export function lean(taste: Taste, vector: number[]): number {
  let sum = taste.start;
  for (let i = 0; i < vector.length; i++) sum += taste.weights[i]! * vector[i]!;
  return sum * (sum > 0 ? taste.up : taste.down);
}

/**
 * Ordinary posts, as the model sees them: `tools/train/ordinary.mjs` makes the file. It has the number of posts and the length
 * of a vector, the model's score of each post, then the vectors as one signed byte for each number.
 */
export class Learner {
  private readonly scores: Float32Array;
  private readonly posts: Float64Array[];
  private readonly average: Float64Array;
  /** Turns a vector so that the ways in which ordinary posts differ anyway count little. */
  private readonly rows: Float64Array[];
  private readonly width: number;
  private readonly size: number;

  constructor(file: ArrayBuffer) {
    const [count, width] = new Uint32Array(file, 0, 2) as unknown as [number, number];
    if (file.byteLength !== 8 + count * (4 + width)) throw new Error("Dross: the ordinary posts don't fit");
    this.width = width;
    this.scores = new Float32Array(file, 8, count);
    const bytes = new Int8Array(file, 8 + count * 4);
    this.posts = Array.from({ length: count }, (_, i) => Float64Array.from(bytes.subarray(i * width, (i + 1) * width), (n) => n / STEPS));
    const fine = this.posts.filter((_, i) => this.scores[i]! < 0);

    this.average = new Float64Array(width);
    for (const post of fine) for (let i = 0; i < width; i++) this.average[i]! += post[i]! / fine.length;
    const spread = Array.from({ length: width }, () => new Float64Array(width));
    for (const post of fine) {
      const from = post.map((n, i) => n - this.average[i]!);
      for (let i = 0; i < width; i++) {
        const row = spread[i]!, by = from[i]! / (fine.length - 1);
        for (let j = 0; j <= i; j++) row[j]! += by * from[j]!;
      }
    }
    const usual = spread.reduce((sum, row, i) => sum + row[i]!, 0) / width;
    for (let i = 0; i < width; i++) spread[i]![i]! += EVEN * usual;
    this.rows = split(spread);
    // Makes the usual ordinary post 1 long.
    this.size = 1;
    this.size = fine.reduce((sum, post) => sum + dot(this.turn(post), this.turn(post)), 0) / fine.length;
  }

  /** `undefined` when the marks teach nothing yet. */
  learn(lessons: Lesson[]): Taste | undefined {
    const recent = lessons.slice(-MOST_LESSONS);
    const turned = recent.map(({ vector }) => this.turn(Float64Array.from(vector, (n) => n / STEPS)));
    const alike = turned.map((a) => Float64Array.from(turned, (b) => dot(a, b) * TRUST / this.size));
    const holds = this.check(recent, turned, alike);
    if (!holds.up && !holds.down) return undefined;
    const taste = this.fit(recent, turned, alike);
    return { ...taste, up: holds.up ? taste.up : 0, down: holds.down ? taste.down : 0 };
  }

  /** Leaves out some marks at a time, and looks whether the rest would have put right what the model had wrong about them. */
  private check(lessons: Lesson[], turned: Float64Array[], alike: Float64Array[]): { up: boolean; down: boolean } {
    const wrong = lessons.map(({ score, slop }) => (score >= 0) !== slop);
    const right = { up: 0, down: 0 }, all = { up: 0, down: 0 };
    lessons.forEach(({ slop }, i) => { if (wrong[i]) all[slop ? "up" : "down"]++; });
    const parts = Math.min(PARTS, lessons.length);
    for (let part = 0; part < parts && Math.max(all.up, all.down) >= FEWEST; part++) {
      const kept = lessons.flatMap((_, i) => (i % parts === part ? [] : [i]));
      const taste = this.fit(kept.map((i) => lessons[i]!), kept.map((i) => turned[i]!), kept.map((i) => Float64Array.from(kept, (j) => alike[i]![j]!)));
      for (let i = part; i < lessons.length; i += parts) {
        const { score, slop, vector } = lessons[i]!;
        if (wrong[i] && (score + lean(taste, vector) >= 0) === slop) right[slop ? "up" : "down"]++;
      }
    }
    const holds = (way: "up" | "down") => right[way] >= Math.max(FEWEST, all[way] * HOLDS);
    return { up: holds("up"), down: holds("down") };
  }

  private fit(lessons: Lesson[], turned: Float64Array[], alike: Float64Array[]): Taste {
    const pull = solve(alike, lessons);
    const sum = new Float64Array(this.width);
    turned.forEach((row, n) => { for (let i = 0; i < sum.length; i++) sum[i]! += row[i]! * pull[n]! * TRUST / this.size; });
    const weights = turnBack(this.rows, sum);
    const start = -dot(weights, this.average);
    const moves = this.posts.map((post) => start + dot(weights, post));
    return {
      weights: Array.from(weights, (n) => n / STEPS), start,
      up: this.limit(moves, 1, MOST_UP), down: this.limit(moves, -1, MOST_DOWN),
    };
  }

  /** The largest part of the move, up to all of it, that lets no more than `most` of the posts change sides. */
  private limit(moves: number[], way: 1 | -1, most: number): number {
    const needed: number[] = [];
    let posts = 0;
    moves.forEach((move, i) => {
      const score = this.scores[i]! * way;
      if (score >= 0) return;
      posts++;
      if (move * way > 0) needed.push(-score / (move * way));
    });
    needed.sort((a, b) => a - b);
    // Just under what the first post too many would need.
    return Math.min(1, (needed[Math.floor(posts * most)] ?? 1) * 0.999);
  }

  private turn(post: Float64Array): Float64Array {
    const out = new Float64Array(this.width);
    for (let i = 0; i < out.length; i++) {
      const row = this.rows[i]!;
      let sum = post[i]! - this.average[i]!;
      for (let j = 0; j < i; j++) sum -= row[j]! * out[j]!;
      out[i] = sum / row[i]!;
    }
    return out;
  }
}

function dot(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

/** The lower triangle whose product with itself is `matrix` (Cholesky). Works in place. */
function split(matrix: Float64Array[]): Float64Array[] {
  matrix.forEach((row, i) => {
    for (let j = 0; j <= i; j++) {
      const other = matrix[j]!;
      let sum = row[j]!;
      for (let k = 0; k < j; k++) sum -= row[k]! * other[k]!;
      row[j] = i === j ? Math.sqrt(sum) : sum / other[j]!;
    }
  });
  return matrix;
}

/** Solves `rows` turned on its side times the answer = `right`. */
function turnBack(rows: Float64Array[], right: Float64Array): Float64Array {
  const out = Float64Array.from(right);
  for (let i = out.length - 1; i >= 0; i--) {
    out[i]! /= rows[i]![i]!;
    for (let j = 0; j < i; j++) out[j]! -= rows[i]![j]! * out[i]!;
  }
  return out;
}

/** Logistic regression on top of the model's own scores, by Newton's method: how hard each mark pulls. */
function solve(alike: Float64Array[], lessons: Lesson[]): Float64Array {
  const total = lessons.length;
  const pull = new Float64Array(total);
  const cost = (pull: Float64Array) => lessons.reduce((sum, { score, slop }, i) => {
    const move = dot(alike[i]!, pull), away = (score + move) * (slop ? -1 : 1);
    return sum + (away > 30 ? away : Math.log1p(Math.exp(away))) + pull[i]! * move / 2;
  }, 0);
  for (let before = cost(pull), round = 0; round < 50; round++) {
    const chance = lessons.map(({ score }, i) => 1 / (1 + Math.exp(-(score + dot(alike[i]!, pull)))));
    // Roots keep the matrix the same on both sides of its diagonal.
    const root = chance.map((p) => Math.sqrt(p * (1 - p) + 1e-6));
    const gap = lessons.map(({ slop }, i) => Number(slop) - chance[i]! - pull[i]!);
    const rows = split(alike.map((row, i) => row.map((n, j) => n * root[i]! * root[j]! + (i === j ? 1 : 0))));
    const step = new Float64Array(total);
    for (let i = 0; i < total; i++) {
      let sum = gap[i]! / root[i]!;
      for (let j = 0; j < i; j++) sum -= rows[i]![j]! * step[j]!;
      step[i] = sum / rows[i]![i]!;
    }
    // (I + W K) step = gap, with W = root²: step = root (I + root K root)⁻¹ gap / root.
    const full = turnBack(rows, step).map((n, i) => n * root[i]!);
    let size = 1, next = pull, now = before;
    do {
      next = pull.map((n, i) => n + full[i]! * size);
      now = cost(next);
      size /= 2;
    } while (now > before && size > 1e-6);
    if (!(now < before)) break;
    pull.set(next);
    if (before - now < 1e-7) break;
    before = now;
  }
  return pull;
}
