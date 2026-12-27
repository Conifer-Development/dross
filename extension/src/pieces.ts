// Cuts a post into the pieces the learned model knows. The model was trained on exactly this, so `words` and `read` in
// `tools/train/pieces.py` must do the same.

/** Marks that don't show, skin tones and accents. */
const DROP = /[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufe00-\ufe0f\ufeff\u{1f3fb}-\u{1f3ff}\u0300-\u036f\u0483-\u0489\u20d0-\u20ff]/gu;
const PLAIN: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', "`": "'", "\r": "\n" };
const EMOJI = "\\u2190-\\u2bff\\u3030\\u303d\\u{1f000}-\\u{1faff}";
const LETTER = "\\p{L}\\p{Nl}\\p{No}";
/** What Python calls a space, which is a little more than JavaScript does. */
const SPACE = "\\s\\x1c-\\x1f\\x85";
const TOKEN = new RegExp(
  `https?://[^${SPACE}]+|@[${LETTER}\\p{Nd}_]+|\\n[${SPACE}]*|[0-9]+|[${EMOJI}]|[${LETTER}]+|[^${SPACE}]`, "gu");
const IS_EMOJI = new RegExp(`^[${EMOJI}]`, "u");

const READ = 1500;
const WORDS = 200;
const LONGEST_WORD = 40;
const LONGEST_PIECE = 18;
/** Pieces of the post itself. A start and an end mark go around them. */
const PIECES = 126;
const UNKNOWN = 1, START = 2, END = 3;

/** Marks such as <url>, or words in small letters. */
export function words(post: string): string[] {
  // Counts whole characters, as Python does.
  const start = Array.from(post.slice(0, READ * 2)).slice(0, READ).join("");
  const text = start.replace(/[‘’“”`\r]/g, (c) => PLAIN[c]!).normalize("NFKD").replace(DROP, "");
  const out: string[] = [];
  for (const [word] of text.matchAll(TOKEN)) {
    const first = word[0]!;
    if (first === "\n") out.push(word.lastIndexOf("\n") > 0 ? "<gap>" : "<line>");
    else if (first === "@" && word.length > 1) out.push("<name>");
    else if (word.startsWith("http") && word.includes("://")) out.push("<url>");
    else if (first >= "0" && first <= "9") out.push(word.length === 1 ? word : `<n${Math.min(word.length, 5)}>`);
    else if (IS_EMOJI.test(word)) out.push(word);
    else {
      const low = word.toLowerCase();
      if (Array.from(word).length > 1 && word === word.toUpperCase() && word !== low) out.push("<caps>");
      out.push(low);
    }
    if (out.length >= WORDS) break;
  }
  return out;
}

export class Pieces {
  private readonly numbers: Map<string, number>;

  constructor(known: string[]) {
    this.numbers = new Map(known.map((piece, i) => [piece, i]));
  }

  read(post: string): number[] {
    const out: number[] = [];
    for (const word of words(post)) {
      out.push(...this.cut(word));
      if (out.length >= PIECES) break;
    }
    return [START, ...out.slice(0, PIECES), END];
  }

  /** The longest known piece first, then the longest that carries on from it. */
  private cut(word: string): number[] {
    const whole = this.numbers.get(word);
    if (whole !== undefined) return [whole];
    if (IS_EMOJI.test(word)) return [this.numbers.get("<emoji>")!];
    const letters = Array.from(word);
    if (letters.length > LONGEST_WORD) return [UNKNOWN];
    const out: number[] = [];
    for (let at = 0; at < letters.length;) {
      let end = Math.min(letters.length, at + LONGEST_PIECE);
      let piece: number | undefined;
      for (; end > at; end--) {
        piece = this.numbers.get((at ? "##" : "") + letters.slice(at, end).join(""));
        if (piece !== undefined) break;
      }
      if (piece === undefined) return [UNKNOWN];
      out.push(piece);
      at = end;
    }
    return out;
  }
}
