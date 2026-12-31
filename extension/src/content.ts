import { CONTEXT, Engine, TAUGHT, type Result } from "./engine";
import type { Question } from "./judge";
import { secondVerdict, UNSURE } from "./model";
import { cut, Memory, trim } from "./memory";
import type { Reading } from "./network.ts";
import { createButton, createNote, type Note } from "./note";
import { ATTRIBUTES, contentOf, focusedId, isOpened, knowsTab, matters, ownHandle, placeButton, POST, readPost, surface, surroundings, type Post } from "./page";
import {
  change, DEFAULTS, onStorageChange, readMarks, readSettings, readTaste, type Change, type Marks, type Settings,
} from "./settings";
import { lean, leanOfAuthor, type Taste } from "./taste.ts";

const HIDDEN = "data-dross-hidden";
/** An update can inject a new script before the previous one stops. */
const LEAVE = "dross-leave";
const SCORES = 1000;
const REMOVED = 200;
/** How long the model may take for one post. Loading it takes about a second. */
const PATIENCE = 10_000;
/** How often to check that Dross is still installed. */
const CHECK = 2000;

/** Manual marks override the model. */
const MARKED: Result = { verdict: "strong", kind: "slop", reasons: ["You marked it"] };
const COPIED: Result = { verdict: "strong", kind: "slop", reasons: ["Copy of a post you marked"] };

const SECOND_REASON = "A second look found it reads like slop";

type Fate = "remove" | "fold" | "label" | "keep";
const FATES: Fate[] = ["keep", "label", "fold", "remove"];

interface Look {
  key: string;
  /** Reuse the previous score while a change to context alone is being evaluated. */
  about: string;
  port?: chrome.runtime.Port;
  score?: number;
}

/** Redact handles as "@someone", strip X links and truncate text before sending it to the judge. */
function words(text: string, most: number): string | undefined {
  const clean = text.replace(/(?<!\w|\w[.-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:(?:x|twitter)\.com|t\.co)\.?(?::\d+)?[/?#][\w\-.~:/?#@!$&'*+,;=%…]*/gi, "")
    .replace(/[@\uFF20]\w+/g, "@someone").trim();
  return cut(clean, most).trim() || undefined;
}

interface Drawn {
  /** Redraw the note only when its inputs change. */
  key: string;
  note?: HTMLElement;
  button?: HTMLElement;
  hidden?: Element;
}

/** Shared state for one page scan. */
interface View {
  active: boolean;
  replies: boolean;
  focused: string | undefined;
  own: string | undefined;
  /** Without the signed-in handle, Dross could send the user's own locked posts. */
  asks: boolean;
}

interface Outcome {
  post: Post;
  reply: boolean;
  result: Result | undefined;
  fate: Fate;
  /** A pending second look can still clear the post. */
  waiting: boolean;
}

interface Removed {
  post: Post;
  reply: boolean;
  reasons: string[];
}

export interface Report {
  /** Distinguish a clean feed from an inactive extension. */
  read: number;
  waiting: number;
  labelled: number;
  removed: { id: string; author: string; text: string; reasons: string[] }[];
}

class Dross {
  private readonly memory: Memory;
  /** Keep filtering off until settings load. */
  private settings: Settings = { ...DEFAULTS, on: false };
  private marks: Marks = {};
  private taste: Taste | undefined;
  /** For each author, posts marked as slop less those marked as not slop. */
  private readonly authors = new Map<string, number>();
  /** Marked texts long enough to recognize a copy of. */
  private prints: { print: bigint; slop: boolean }[] = [];
  /** Cache by text to avoid comparing every mark on each scan. */
  private readonly verdicts = new Map<string, boolean | undefined>();
  private reads = 0;
  private readonly drawn = new Map<Element, Drawn>();
  private readonly shown = new Set<string>();
  /** Keep Undo available for posts marked in this tab. */
  private readonly justMarked = new Set<string>();
  private lastMarked: string | undefined;
  /** Reuse scores across unrelated DOM changes. */
  private readonly scores = new Map<string, { key: string; result: Result }>();
  /** "waiting" indicates an outstanding request and `undefined` a failed one. */
  private readonly learned = new Map<string, Reading | "waiting" | undefined>();
  /** Limit each tab to one request at a time so long feeds cannot monopolize the model. */
  private readonly questions = new Map<string, Element>();
  private readonly looks = new Map<Element, Look>();
  private readonly eligible = new Set<Element>();
  /** Limit late changes to posts already on screen. */
  private readonly most = new Map<string, Fate>();
  private stale = false;
  private asking = false;
  private asked: string | undefined;
  private readonly read = new Set<string>();
  private readonly labelled = new Set<string>();
  /** Newest last. Folded posts are here too. */
  private readonly removed = new Map<string, Removed>();
  private readonly observer = new MutationObserver((changes) => {
    if (changes.some(matters)) this.scanSoon();
  });
  private waiting = false;
  private stopped = false;
  private check: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly engine: Engine) {
    this.memory = new Memory(engine);
  }

  start(): void {
    document.dispatchEvent(new Event(LEAVE));
    document.addEventListener(LEAVE, () => this.stop(), { once: true });
    // Firefox can stop the previous script before cleanup, leaving hidden posts without a working Show button.
    for (const ours of document.querySelectorAll("dross-note, dross-mark")) ours.remove();
    for (const hidden of document.querySelectorAll(`[${HIDDEN}]`)) hidden.removeAttribute(HIDDEN);
    this.observer.observe(document.documentElement, {
      childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ATTRIBUTES,
    });
    // Subscribe before reading settings to avoid missing concurrent changes.
    onStorageChange(() => { this.stale = true; void this.readAll(); });
    void this.readAll();
    chrome.runtime.onMessage.addListener((message, _sender, reply) => {
      if (this.stopped) return;
      if (message.show) this.show(message.show);
      const wrong = this.removed.get(message.fine);
      if (wrong) this.mark(wrong.post, wrong.reply, false);
      if (message.report) reply(this.report());
    });
    // Chrome sends no removal event, and an idle page may never trigger another scan.
    this.check = setInterval(() => { if (!isInstalled()) this.stop(); }, CHECK);
  }

  private async readAll(): Promise<void> {
    const read = ++this.reads;
    try {
      const [settings, marks, taste] = await Promise.all([readSettings(), readMarks(), readTaste()]);
      if (read !== this.reads) return;
      if (!settings.on || !settings.secondLook || settings.judge !== this.settings.judge) this.forgetLooks();
      if (settings.mode !== this.settings.mode) this.most.clear();
      [this.settings, this.taste, this.stale] = [settings, taste, false];
      // The settings change may have invalidated queued requests in the background page.
      for (const [article, look] of this.looks) {
        if (look.score !== undefined) continue;
        look.port?.disconnect();
        this.looks.delete(article);
      }
      this.remember(marks);
      // Preload the model in case the browser unloaded it while idle.
      if (settings.on) chrome.runtime.sendMessage("wake").catch(() => undefined);
      this.scanSoon();
    } catch (error) {
      this.fail(error);
    }
  }

  private remember(marks: Marks): void {
    this.marks = marks;
    this.authors.clear();
    for (const { author, slop } of Object.values(marks)) {
      if (author) this.authors.set(author, (this.authors.get(author) ?? 0) + (slop ? 1 : -1));
    }
    // Newer marks take precedence.
    this.prints = Object.values(marks).reverse().map(({ text, slop }) => ({ print: this.engine.fingerprint(text), slop }))
      .filter(({ print }) => print !== 0n);
    this.verdicts.clear();
  }

  private verdictOn(post: Post): boolean | undefined {
    const own = this.marks[post.id];
    if (own) return own.slop;
    if (!this.prints.length) return undefined;
    if (!this.verdicts.has(post.text)) {
      const print = this.engine.fingerprint(post.text);
      this.verdicts.set(post.text, this.prints.find((marked) => this.engine.isCopy(print, marked.print))?.slop);
    }
    return this.verdicts.get(post.text);
  }

  /** Restore hidden posts on failure so the feed remains usable. */
  private fail(error: unknown): void {
    if (this.stopped) return;
    if (isInstalled()) console.error("Dross stopped on this page. Reload it to start again.", error);
    this.stop();
  }

  private stop(): void {
    this.stopped = true;
    clearInterval(this.check);
    this.observer.disconnect();
    this.forgetLooks();
    for (const [article] of this.drawn) this.undraw(article);
  }

  private report(): Report {
    const removed = [...this.removed].map(([id, { post, reasons }]) => ({ id, author: post.author, text: cut(post.text, 200), reasons })).reverse();
    return { read: this.read.size, waiting: this.questions.size, labelled: this.labelled.size, removed };
  }

  private scanSoon(): void {
    if (this.waiting) return;
    this.waiting = true;
    requestAnimationFrame(() => {
      this.waiting = false;
      if (this.stopped) return;
      if (!isInstalled()) return this.stop();
      try { this.scan(); } catch (error) { this.fail(error); }
    });
  }

  private scan(): void {
    const place = surface(), own = ownHandle();
    const view: View = {
      active: this.settings.on && this.settings.surfaces[place],
      replies: place === "replies", focused: focusedId(), own, asks: this.settings.secondLook && own !== undefined && knowsTab(),
    };
    const posts = [...document.querySelectorAll(POST)].map((article) => ({ article, post: readPost(article) }));
    // X removes articles and reuses them for different posts.
    const articles = new Set(posts.map(({ article }) => article));
    for (const [article] of this.drawn) if (!articles.has(article)) this.undraw(article);
    // Record every post first, so that all copies in a thread are judged alike.
    if (view.active) for (const { post } of posts) if (post) this.memory.add(post, post.id === view.focused);

    if (view.active && view.asks) {
      for (const { post } of posts) {
        if (post) this.memory.record(post, this.publicPost(post, view));
      }
    }
    this.eligible.clear();
    const outcomes = new Map<string, Outcome>();
    for (const { article, post } of posts) {
      const outcome = this.judge(article, post, view);
      if (!outcome) continue;
      // If X shows a post twice, keep the more restrictive result available for undo.
      const before = outcomes.get(outcome.post.id);
      if (!before || FATES.indexOf(outcome.fate) > FATES.indexOf(before.fate)) outcomes.set(outcome.post.id, outcome);
    }
    for (const [article, look] of this.looks) {
      if (this.eligible.has(article)) continue;
      look.port?.disconnect();
      this.looks.delete(article);
    }
    for (const outcome of outcomes.values()) this.count(outcome);

    const ids = new Set(outcomes.keys());
    const readable = posts.flatMap(({ post }) => post ?? []);
    this.memory.tidy(readable);
    trim(this.scores, SCORES, ids);
    trim(this.removed, REMOVED, ids);
    trim(this.most, SCORES, ids);
    const texts = new Set(view.active ? readable.map(({ text }) => text) : []);
    // Discard stale requests so they cannot delay visible posts.
    for (const text of this.questions.keys()) {
      if (texts.has(text) || text === this.asked) continue;
      this.questions.delete(text);
      this.learned.delete(text);
    }
    trim(this.learned, SCORES, texts);
    trim(this.verdicts, SCORES, texts);
  }

  private judge(article: Element, post: Post | undefined, view: View): Outcome | undefined {
    if (!post || post.author === view.own) {
      this.draw(article, "", "keep");
      return undefined;
    }
    const reply = view.replies && post.id !== view.focused;
    const mark = view.active ? this.marks[post.id] : undefined;
    const said = view.active ? this.verdictOn(post) : undefined;
    const result = !view.active || (!mark && this.settings.allowed.includes(post.author)) || said === false ? undefined
      : said ? (mark ? MARKED : COPIED) : this.score(article, post, reply, view);
    let fate = this.decide(post, result);
    const look = this.eligible.has(article) ? this.looks.get(article) : undefined;
    const most = look && this.most.get(post.id);
    if (most && FATES.indexOf(fate) > FATES.indexOf(most)) fate = most;

    const fresh = mark && this.justMarked.has(post.id);
    const asking = fresh && !this.settings.asked && post.id === this.lastMarked;
    const key = JSON.stringify([post.id, post.author, post.open, post.text, fate, result?.reasons, mark?.slop, fresh, asking, view.active]);
    this.draw(article, key, fate, () => ({
      note: fate !== "keep" || fresh ? createNote(this.describe(post, reply, fate, result, mark?.slop, asking)) : undefined,
      // The note already includes the controls.
      button: view.active && fate === "keep" && !mark ? createButton(() => this.mark(post, reply, true)) : undefined,
    }));
    return { post, reply, result, fate, waiting: look?.port !== undefined };
  }

  private describe(post: Post, reply: boolean, fate: Fate, result: Result | undefined, marked: boolean | undefined, asking = false): Note {
    const folded = fate === "fold";
    const show = folded ? [{ name: "Show", label: `Show the post by @${post.author}`, run: () => this.show(post.id) }] : [];
    if (marked !== undefined) {
      return {
        text: marked ? "You marked this as slop" : "You marked this as not slop", folded,
        actions: [...show, { name: "Undo", run: () => this.save({ unmark: post.id }) }],
        question: asking ? {
          text: "Send your marks to help train Dross? That's the text and link of posts you mark, and your verdict. Posts from locked accounts stay here.",
          actions: [
            { name: "Send my marks", run: () => this.save({ share: true }) },
            { name: "Keep them here", run: () => this.save({ set: { asked: true } }) },
          ],
        } : undefined,
      };
    }
    const allow = folded ? [] : [{ name: `Allow @${post.author}`, run: () => this.save({ allow: post.author }) }];
    return {
      text: result!.reasons[0] === SECOND_REASON ? SECOND_REASON
        : `${folded ? "Folded: reads like" : "Reads like"} ${result!.kind} · ${result!.reasons.join(", ")}`, folded,
      actions: [...show, { name: "Not slop", run: () => this.mark(post, reply, false) }, ...allow],
    };
  }

  /** Uncertain verdicts use the next less restrictive action. */
  private decide(post: Post, result: Result | undefined): Fate {
    if (!result || result.verdict === "fine") return "keep";
    // Keep explicitly opened or restored posts visible.
    if (this.settings.mode === "label" || isOpened(post) || this.shown.has(post.id)) return "label";
    // Preserve the undo control after a manual mark.
    if (this.marks[post.id] && this.justMarked.has(post.id)) return "fold";
    const strong = result.verdict === "strong";
    if (this.settings.mode === "remove") return strong ? "remove" : "fold";
    return strong ? "fold" : "label";
  }

  private count({ post, reply, result, fate, waiting }: Outcome): void {
    if (result) this.read.add(post.id);
    this.labelled.delete(post.id);
    if (!result || fate === "keep") {
      this.removed.delete(post.id);
      this.memory.unflag(post);
      return;
    }
    if (!waiting) this.memory.flag(post);
    if (fate === "label") {
      this.removed.delete(post.id);
      this.labelled.add(post.id);
    } else this.removed.set(post.id, { post, reply, reasons: result.reasons });
  }

  /** Keep the post unchanged until scoring completes to avoid marking it twice. */
  private ask(text: string, article: Element): Reading | "waiting" | undefined {
    // X may show the same post in a new article.
    if (this.questions.has(text)) this.questions.set(text, article);
    if (this.learned.has(text)) return this.learned.get(text);
    this.learned.set(text, "waiting");
    this.questions.set(text, article);
    void this.askAll();
    return "waiting";
  }

  private async askAll(): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    // Defer until the scan finishes so the nearest post gets priority.
    await undefined;
    for (let text = this.nearest(); text !== undefined && !this.stopped; text = this.nearest()) {
      this.asked = text;
      let late = false;
      const patience = new Promise<null>((done) => setTimeout(() => { late = true; done(null); }, PATIENCE));
      const answer: Reading | null = await Promise.race([chrome.runtime.sendMessage({ judge: text }), patience]).catch(() => null);
      // Fall back to signals for the whole queue to avoid a timeout per post.
      for (const done of late ? [...this.questions.keys()] : [text]) {
        this.learned.set(done, answer ?? undefined);
        this.questions.delete(done);
      }
      this.scanSoon();
    }
    this.asked = undefined;
    this.asking = false;
  }

  /** Prioritize visible posts from the top, then the nearest offscreen post. */
  private nearest(): string | undefined {
    let best: string | undefined, least = Infinity;
    for (const [text, article] of this.questions) {
      const { top, bottom } = article.getBoundingClientRect();
      const away = bottom < 0 ? innerHeight - bottom : Math.max(top, 0);
      if (away < least) [best, least] = [text, away];
    }
    return best;
  }

  private score(article: Element, post: Post, reply: boolean, view: View): Result | undefined {
    const learned = this.ask(post.text, article);
    if (learned === "waiting") return undefined;
    const context = (reply ? CONTEXT.reply : 0)
      | (reply && this.memory.isEcho(post, view.focused) ? CONTEXT.echo : 0)
      | (this.memory.isCopied(post) ? CONTEXT.copied : 0)
      | (this.memory.isRepeatAuthor(post) ? CONTEXT.repeatAuthor : 0)
      | (post.replyHeavy ? CONTEXT.replyHeavy : 0);
    const moved = (learned && this.taste ? lean(this.taste, learned.vector) : 0) + leanOfAuthor(this.authors.get(post.author) ?? 0);
    // Only local signals can detect copies, echoes and reply farming. Author history alone is insufficient.
    if (learned && view.asks && post.open && !(context & ~(CONTEXT.reply | CONTEXT.repeatAuthor)) && learned.score >= UNSURE.low && learned.score <= UNSURE.high) {
      const answer = this.secondLook(article, post, view);
      if (answer !== undefined) {
        const verdict = secondVerdict(answer, this.settings.mode, moved);
        const taught = secondVerdict(answer, this.settings.mode, 0) === "fine";
        return { verdict, kind: "slop", reasons: [taught ? TAUGHT : SECOND_REASON] };
      }
    }
    const key = `${context}|${moved}|${learned?.score}|${post.text}`;
    const before = this.scores.get(post.id);
    if (before?.key === key) return before.result;
    const result = this.engine.score(post.text, context, learned?.score, moved);
    this.scores.set(post.id, { key, result });
    return result;
  }

  private publicPost(post: Post, view: View): boolean {
    return post.open && post.author !== view.own && !this.settings.allowed.includes(post.author) && this.verdictOn(post) === undefined;
  }

  private forgetLooks(): void {
    this.memory.forgetHistory();
    for (const look of this.looks.values()) look.port?.disconnect();
    this.looks.clear();
    this.most.clear();
  }

  private secondLook(article: Element, post: Post, view: View): number | undefined {
    const text = words(post.text, 2000);
    if (!text) return undefined;
    const { quote, pictures } = surroundings(article);
    const quoted = quote && this.publicPost(quote, view) ? words(quote.text, 1000) : undefined;
    const earlier = this.memory.earlier(post).filter((other) => this.publicPost(other, view))
      .flatMap((other) => words(other.text, 400) ?? []);
    const question: Question = { text, quoted, pictures, earlier: earlier.length ? earlier : undefined };
    const key = JSON.stringify([post.id, post.author, question]);
    this.eligible.add(article);
    const before = this.looks.get(article);
    if (before?.key === key) return before.score;
    if (this.stale) return undefined;
    before?.port?.disconnect();
    const port = chrome.runtime.connect({ name: "secondLook" });
    const about = `${post.id}|${post.text}`;
    const look: Look = { key, about, port, score: before?.about === about ? before.score : undefined };
    this.looks.set(article, look);
    port.onDisconnect.addListener(() => { delete look.port; });
    port.onMessage.addListener((score) => {
      delete look.port;
      port.disconnect();
      if (typeof score !== "number" || this.looks.get(article) !== look) return;
      look.score = score;
      // Never hide a visible post on a late result. A folded line counts as visible.
      const whole = article.getClientRects().length > 0;
      const { top, bottom, height } = (whole ? article : this.drawn.get(article)?.note ?? article).getBoundingClientRect();
      if (height && bottom > 0 && top < innerHeight) this.most.set(post.id, whole ? "label" : "fold");
      this.scanSoon();
    });
    port.postMessage({ judge: this.settings.judge, question });
    return look.score;
  }

  private draw(article: Element, key: string, fate: Fate, make?: () => Pick<Drawn, "note" | "button">): void {
    const before = this.drawn.get(article);
    // X can move an article or redraw its buttons. Restore the old container before hiding the new one.
    const inPlace = (!before?.note || before.note.nextSibling === article) && (!before?.button || article.contains(before.button))
      && (!before?.hidden || before.hidden.contains(article));
    if (before?.key === key && inPlace) return;
    this.undraw(article);
    const drawn: Drawn = { key };
    if (fate === "remove") {
      drawn.hidden = contentOf(article);
    } else {
      if (fate === "fold") drawn.hidden = article;
      Object.assign(drawn, make?.());
      if (drawn.note) article.before(drawn.note);
      if (drawn.button) placeButton(article, drawn.button);
      if (!drawn.button?.isConnected) delete drawn.button;
    }
    drawn.hidden?.setAttribute(HIDDEN, "");
    this.drawn.set(article, drawn);
  }

  private undraw(article: Element): void {
    const drawn = this.drawn.get(article);
    drawn?.note?.remove();
    drawn?.button?.remove();
    drawn?.hidden?.removeAttribute(HIDDEN);
    this.drawn.delete(article);
  }

  private show(id: string): void {
    this.shown.add(id);
    this.scanSoon();
  }

  /** Apply changes only after a successful save. */
  private save(what: Change): void {
    change(what).catch(console.error);
  }

  private mark(post: Post, reply: boolean, slop: boolean): void {
    this.justMarked.add(post.id);
    this.lastMarked = post.id;
    this.shown.delete(post.id);
    const { id, author, text, open } = post;
    this.save({ mark: { id, author, text, reply, slop, open } });
  }
}

/** The extension ID becomes unavailable on removal or update. */
function isInstalled(): boolean {
  return chrome.runtime?.id !== undefined;
}

new Dross(await Engine.load()).start();
