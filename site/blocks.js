// The picture in the opening: a feed of post cards made of square blocks, as in Conifer's own posts. The slop card slides out,
// as in Dross's icon, and crumbles into the stream below. Nothing here touches the page: a picture is one brightness per block.

/** From the darkest block to the lightest. The fourth is Conifer's cyan. */
const RAMP = [[6, 44, 66], [14, 92, 138], [31, 146, 200], [59, 187, 238], [122, 212, 250], [200, 238, 252], [240, 248, 252]];
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, f) => a + (b - a) * f;
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export function ink(b) {
  const at = clamp(b) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, at | 0);
  return RAMP[i].map((q, n) => Math.round(mix(q, RAMP[i + 1][n], at - i)));
}
/** The same numbers every time, so the picture is the same on every visit. */
const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const bell = (r) => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r());

const CARD = { w: 46, h: 13, deep: 7 }, PITCH = 17;
/** How much room the feed takes, in blocks, with some of the space the slop card slides into. */
export const FEED = { w: CARD.w + CARD.deep + 10, h: 5 * PITCH + (CARD.w >> 1) + 4 };
const CARDS = [{ lines: [27, 20] }, { lines: [24, 28] }, { lines: [28, 28], slop: true }, { lines: [28, 14] }, { lines: [22, 26] }];
/** In seconds: the cards are built, the slop one slides out by OUT columns, and then it crumbles from the right as far as LEFT. */
const BUILT = 1.7, SLIDE = 2, GO = 2.7, OUT = 16, LEFT = 25, FALL = 2.2;
/** From here on the slop card keeps crumbling and the stream keeps moving. Any moment after this shows the whole idea. */
export const SETTLED = 7.2;

/** The blocks of one card, seen from the front left. The front comes last, so it covers the top and the side. */
function card({ lines, slop }) {
  const { w, h, deep } = CARD, out = [], side = slop ? 0.36 : 0.2;
  for (let k = deep; k > 0; k--) {
    for (let x = 0; x < w; x++) out.push({ c: x + k, r: Math.floor((x - k) / 2), b: (slop ? 0.82 : 0.7) - 0.2 * (x / w) - 0.012 * k });
    for (let y = 0; y < h; y++) out.push({ c: w - 1 + k, r: y + Math.floor((w - 1 - k) / 2), b: side - 0.012 * k });
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const face = x >= 4 && x < 11 && y >= 3 && y < 10, line = x >= 14 && ((y >= 3 && y < 5 && x < 14 + lines[0]) || (y >= 7 && y < 9 && x < 14 + lines[1]));
      out.push({ c: x, r: y + (x >> 1), b: slop ? (face || line ? 0.12 : x === 0 ? 0.9 : 0.52) : face ? 0.97 : line ? 0.57 : x === 0 ? 0.84 : x === w - 1 ? 0.38 : 0.13 + 0.07 * (1 - x / w) });
    }
  }
  return out;
}

export class Scene {
  /** The feed's top left corner, the row the stream runs along, and how many columns and rows there are. */
  constructor(columns, rows, c, r, size = 1) {
    Object.assign(this, { columns, rows, c, r, size, at: new Float32Array(columns * rows) });
    this.base = r + FEED.h - 1;
    const roll = dice(31);
    this.cards = CARDS.map((kind, n) => ({ ...kind, n, blocks: card(kind).map((q) => ({ ...q, dc: bell(roll) * 22, dr: bell(roll) * 16, wait: roll(), fall: 0.8 + roll() * 0.7, off: bell(roll) })) }));
    const bits = dice(21);
    this.bits = Array.from({ length: Math.round((columns + 8) * 8.5) }, () => {
      const e = bits(), side = bits() < 0.5 ? 0 : 1, v = e < 0.36 ? Math.abs(side - Math.abs(bell(bits)) * 0.045) : (1 - Math.cos(Math.PI * bits())) / 2, m = bits();
      return { s: bits(), v, j: m < 0.03 ? bell(bits) * 5 : m < 0.3 ? bell(bits) * 1.4 : bell(bits) * 0.45, go: 23 * (0.85 + 0.3 * bits()) * (bits() < 0.25 ? 1.7 : 1), b: bits() ** 1.35, tail: 1 + Math.floor(bits() * bits() * 5) };
    });
  }
  /** The stream's two edges at a column. It folds over itself, narrows under the feed and rises to the right. */
  edges(x) {
    const under = this.c + 20, back = under - x, u = clamp((x - under) / Math.max(46, this.columns - under));
    const middle = this.base + 2.2 * this.size * Math.sin(back / 19 + 0.6) - 34 * this.size * u ** 2.3, half = mix(this.size * (11 * Math.cos(back / 27 - 0.35) + 2.5 * Math.sin(back / 11)), 3.4, ease(u * 1.7));
    return [middle - half, middle + half];
  }
  lay(c, r, b) { if (c >= 0 && c < this.columns && r >= 0 && r < this.rows && b > this.at[r * this.columns + c]) this.at[r * this.columns + c] = b; }
  put(c, r, b) { if (c >= 0 && c < this.columns && r >= 0 && r < this.rows) this.at[r * this.columns + c] = b; }

  draw(t) {
    this.at.fill(0);
    this.stream(t);
    const out = Math.round(OUT * ease((t - SLIDE) / 0.8)), loose = [];
    // The lowest first, because each card hangs in front of the one below it.
    for (const { n, slop, blocks } of this.cards.toReversed()) {
      const on = t / BUILT - n * 0.05;
      for (const p of blocks) {
        const e = on >= 1 ? 1 : clamp((on - p.wait * 0.45) / 0.5);
        if (e <= 0) continue;
        const c = this.c + p.c + (slop ? out : 0), r = this.r + 4 + p.r + n * PITCH + (slop ? out >> 1 : 0);
        if (slop && p.c + p.off * 3 > LEFT) {
          // Spread evenly over one fall, so that they trickle and never bunch up.
          const since = t - GO - (1 - p.c / (CARD.w + CARD.deep)) * 1.6 - ((p.wait / 0.6) % 1) * FALL;
          if (since > 0) { loose.push([p, c, r, since]); continue; }
        }
        const away = (1 - e) ** 3;
        if (e < 1) this.lay(Math.round(c + p.dc * away), Math.round(r + p.dr * away), p.b * clamp(e * 1.6));
        else this.put(c, r, p.b);
      }
    }
    for (const [p, c, r, all] of loose) {
      // Fewer blocks than the card had, or the fall would look like a wall. Each one breaks off again and again.
      if (p.wait > 0.6) continue;
      const since = all % FALL, x = c + (5 + 8 * p.fall) * since + p.off * 3 * since, y = r - 4 * since * p.fall + 24 * since * since * p.fall, [top, bottom] = this.edges(x), floor = mix(top, bottom, p.wait * 1.6);
      if (y < floor) this.lay(Math.round(x), Math.round(y), clamp(p.b * 0.75 + 0.3, 0.2, 0.95) * (all < FALL ? 1 : clamp(since * 5)));
    }
    return this.at;
  }
  stream(t) {
    const long = this.columns + 8, front = (t - 0.1) * 130;
    for (const p of this.bits) {
      const s0 = (p.s * long + t * p.go) % long, part = s0 % 1;
      for (let k = -1; k <= p.tail; k++) {
        const s = Math.floor(s0) - k;
        if (s < 0 || s + (p.b - 0.5) * 50 > front) continue;
        const x = s - 4, [a, b] = this.edges(x), near = clamp((x - this.c + 46) / 60) * (1 - 0.45 * clamp((x - this.c - 74) / 50));
        const tail = k < 0 ? part : clamp(1 - (k + part) / (p.tail + 1));
        let light = (0.4 + 0.6 * ease(near)) * (0.32 + 0.95 * p.b) * (0.4 + 0.6 * tail) * (0.55 + 0.45 * clamp(tail * 2));
        if (k < 0) light *= part;
        this.lay(x, Math.floor(a + (b - a) * p.v + p.j * (1 - near * 0.6)), light);
      }
    }
  }
}

/** Shows a picture on a canvas: `cell` pixels for each block, with a narrow gap. */
export function paint(context, at, columns, cell) {
  const gap = Math.max(1, Math.round(cell / 4)), size = cell - gap;
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  for (let i = 0; i < at.length; i++) {
    if (at[i] < 0.03) continue;
    const [r, g, b] = ink(at[i]);
    context.fillStyle = `rgb(${r},${g},${b})`;
    context.fillRect((i % columns) * cell, Math.floor(i / columns) * cell, size, size);
  }
}
