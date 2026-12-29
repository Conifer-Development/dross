// Runs on X: scores each post as it appears, then removes it, folds it, labels it or leaves it alone.
import { CONTEXT, Engine, TAUGHT, type Result } from "./engine";
import type { Question } from "./judge";
import { secondVerdict, UNSURE } from "./model";
import { Memory, trim } from "./memory";
import type { Reading } from "./network.ts";
import { createButton, createNote, type Note } from "./note";
import { ATTRIBUTES, contentOf, focusedId, isOpened, knowsTab, matters, ownHandle, placeButton, POST, readPost, surface, surroundings, type Post } from "./page";
import {
  change, DEFAULTS, onStorageChange, readMarks, readSettings, readTaste, type Change, type Marks, type Settings,
} from "./settings";
import { lean, leanOfAuthor, type Taste } from "./taste.ts";

/** page.css hides what carries this. */
const HIDDEN = "data-dross-hidden";
/** A new copy of this script tells an older one to leave, for instance after an update. */
const LEAVE = "dross-leave";
const SCORES = 1000;
const REMOVED = 200;
/** How long the model may take for one post. Loading it takes about a second. */
const PATIENCE = 10_000;
/** How often to check that Dross is still installed. */
const CHECK = 2000;

/** What a post marked as slop gets, whatever the model says. */
const MARKED: Result = { verdict: "strong", kind: "slop", reasons: ["You marked it"] };
const COPIED: Result = { verdict: "strong", kind: "slop", reasons: ["Copy of a post you marked"] };

const SECOND_REASON = "A second look found it reads like slop";

type Fate = "remove" | "fold" | "label" | "keep";
const FATES: Fate[] = ["keep", "label", "fold", "remove"];

interface Look {
  key: string;
  /** The post and its text. When only what stands around it changed, the last score holds until the new one is here. */
  about: string;
  port?: chrome.runtime.Port;
  score?: number;
}

/** What may leave the device: names become "@someone" and links to X go. The judge counts UTF-8 bytes. */
function words(text: string, limit: number): string | undefined {
  const clean = text.replace(/(?<!\w|\w[.-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:(?:x|twitter)\.com|t\.co)\.?(?::\d+)?[/?#][\w\-.~:/?#@!$&'*+,;=%…]*/gi, "")
    .replace(/[@\uFF20]\w+/g, "@someone").trim();
  return clean && new TextEncoder().encode(clean).length <= limit ? clean : undefined;
}

interface Drawn {
  /** What the note depends on. The post is drawn again only when this changes. */
  key: string;
  note?: HTMLElement;
  /** The button in the post's own row of buttons. */
  button?: HTMLElement;
  hidden?: Element;
}

/** What is the same for every post in one look at the page. */
interface View {
  active: boolean;
  replies: boolean;
  focused: string | undefined;
  own: string | undefined;
  /** Whether posts here may go for a second look. Without your handle Dross could send your own locked posts. */
  asks: boolean;
}

interface Outcome {
  post: Post;
  reply: boolean;
  result: Result | undefined;
  fate: Fate;
  /** Whether a second look is on its way, which may still clear it. */
  waiting: boolean;
}

interface Removed {
  post: Post;
  reply: boolean;
  reasons: string[];
}

/** What the popup shows about this tab. */
export interface Report {
  /** Posts Dross judged, so that a clean feed doesn't look like a broken extension. */
  read: number;
  /** Posts the model hasn't answered for yet. */
  waiting: number;
  labelled: number;
  removed: { id: string; author: string; text: string; reasons: string[] }[];
}

class Dross {
  private readonly memory: Memory;
  /** Off until they are read. */
  private settings: Settings = { ...DEFAULTS, on: false };
  private marks: Marks = {};
  private taste: Taste | undefined;
  /** For each author, posts marked as slop less those marked as not slop. */
  private readonly authors = new Map<string, number>();
  /** Marked texts long enough to recognize a copy of. */
  private prints: { print: bigint; slop: boolean }[] = [];
  /** By text, because comparing takes a while with many marks. */
  private readonly verdicts = new Map<string, boolean | undefined>();
  private reads = 0;
  private readonly drawn = new Map<Element, Drawn>();
  /** Posts the person chose to see. */
  private readonly shown = new Set<string>();
  /** Posts marked in this tab. They keep a line that can take the mark back. */
  private readonly justMarked = new Set<string>();
  private lastMarked: string | undefined;
  /** The page changes far more often than a post does, so a score is kept until what it depends on changes. */
  private readonly scores = new Map<string, { key: string; result: Result }>();
  /** What the model makes of each text. "waiting" until the background page answers, and `undefined` if it can't. */
  private readonly learned = new Map<string, Reading | "waiting" | undefined>();
  /** Texts to ask about and where they are, one at a time, so that a long page in one tab doesn't hold up another. */
  private readonly questions = new Map<string, Element>();
  private readonly looks = new Map<Element, Look>();
  private readonly eligible = new Set<Element>();
  /** What a second look may do at most to a post that was on the screen when the answer came. */
  private readonly most = new Map<string, Fate>();
  /** Whether something was saved that this page hasn't read yet. */
  private stale = false;
  private asking = false;
  /** The text the model is reading now. */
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
    // Firefox stops an older copy before it can tidy up, and its marks would hide posts that nothing can show again.
    for (const ours of document.querySelectorAll("dross-note, dross-mark")) ours.remove();
    for (const hidden of document.querySelectorAll(`[${HIDDEN}]`)) hidden.removeAttribute(HIDDEN);
    this.observer.observe(document.documentElement, {
      childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ATTRIBUTES,
    });
    // Listen first, so that no change falls between reading and listening.
    onStorageChange(() => { this.stale = true; void this.readAll(); });
    void this.readAll();
    chrome.runtime.onMessage.addListener((message, _sender, reply) => {
      if (this.stopped) return;
      if (message.show) this.show(message.show);
      const wrong = this.removed.get(message.fine);
      if (wrong) this.mark(wrong.post, wrong.reply, false);
      if (message.report) reply(this.report());
    });
    // Chrome doesn't tell a page that an extension was removed, and a page nobody touches never changes.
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
      // The background page may have dropped these because of this very change.
      for (const [article, look] of this.looks) {
        if (look.score !== undefined) continue;
        look.port?.disconnect();
        this.looks.delete(article);
      }
      this.remember(marks);
      // The browser may have put the model away. Fetching it now is quicker than when the first post is there.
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
    // The newest first, because a later mark counts more than an earlier one.
    this.prints = Object.values(marks).reverse().map(({ text, slop }) => ({ print: this.engine.fingerprint(text), slop }))
      .filter(({ print }) => print !== 0n);
    this.verdicts.clear();
  }

  /** What the person said about this post, or about one with nearly the same text. */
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

  /** Without Dross the page works as X made it, so when something breaks, nothing may stay hidden. */
  private fail(error: unknown): void {
    if (this.stopped) return;
    if (isInstalled()) console.error("Dross stopped on this page. Reload it to start again.", error);
    this.stop();
  }

  /** Puts the page back as X made it. */
  private stop(): void {
    this.stopped = true;
    clearInterval(this.check);
    this.observer.disconnect();
    this.forgetLooks();
    for (const [article] of this.drawn) this.undraw(article);
  }

  private report(): Report {
    const removed = [...this.removed].map(([id, { post, reasons }]) => ({ id, author: post.author, text: post.text.slice(0, 200), reasons })).reverse();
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
    // X takes articles away, and also turns them into something else.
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
      // X can show one post twice. The one that is hidden most needs its way back.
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
    // Posts that left the page would hold up the ones on it.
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
      // A post that has a note has its choices there.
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

  /** Clear cases go. Uncertain ones get the gentler treatment one step down. */
  private decide(post: Post, result: Result | undefined): Fate {
    if (!result || result.verdict === "fine") return "keep";
    // The post someone opened stays open, and so does one they asked to see.
    if (this.settings.mode === "label" || isOpened(post) || this.shown.has(post.id)) return "label";
    // One they just marked leaves a line, so that a slip can be undone.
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

  /** Asks about a text once. Until the answer comes, the post stays as X made it, so that it isn't marked twice. */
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
    // Lets the scan that found this post find the others, so that the nearest goes first.
    await undefined;
    for (let text = this.nearest(); text !== undefined && !this.stopped; text = this.nearest()) {
      this.asked = text;
      let late = false;
      const patience = new Promise<null>((done) => setTimeout(() => { late = true; done(null); }, PATIENCE));
      const answer: Reading | null = await Promise.race([chrome.runtime.sendMessage({ judge: text }), patience]).catch(() => null);
      // When the background page hangs, signals decide about the rest too, instead of each waiting its turn.
      for (const done of late ? [...this.questions.keys()] : [text]) {
        this.learned.set(done, answer ?? undefined);
        this.questions.delete(done);
      }
      this.scanSoon();
    }
    this.asked = undefined;
    this.asking = false;
  }

  /** The question about the post nearest to what is on the screen, and of those on it, the topmost. */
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
    // The judge can't see copies, echoes and farmed replies, so those are decided here. A repeat author alone decides nothing.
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
    const text = words(post.text, 8192);
    if (!text) return undefined;
    const { quote, pictures } = surroundings(article);
    const quoted = quote && this.publicPost(quote, view) ? words(quote.text, 4096) : undefined;
    const earlier = this.memory.earlier(post).filter((other) => this.publicPost(other, view))
      .flatMap((other) => words(other.text, 4096) ?? []);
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
      // What someone may be reading doesn't disappear. A folded post is on the screen as its line.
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
    // X may move an article to another box, and then the old box must not stay hidden. It may also draw the buttons again.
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

  /** The page changes once it is saved. A change that failed leaves everything as it was. */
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

/** The id goes away when the extension is removed or updated. */
function isInstalled(): boolean {
  return chrome.runtime?.id !== undefined;
}

new Dross(await Engine.load()).start();
