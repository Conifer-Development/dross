// Runs on X: scores each post as it appears, then removes it, folds it, labels it or leaves it alone.
import { CONTEXT, Engine, type Result } from "./engine";
import { Memory, trim } from "./memory";
import { createNote, type Action } from "./note";
import { ATTRIBUTES, contentOf, focusedId, isOpened, matters, ownHandle, POST, readPost, surface, type Post } from "./page";
import {
  change, DEFAULTS, onStorageChange, readExamples, readSettings, type Change, type Example, type Settings,
} from "./settings";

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

type Fate = "remove" | "fold" | "label" | "keep";
const FATES: Fate[] = ["keep", "label", "fold", "remove"];

interface Drawn {
  /** What the note depends on. The post is drawn again only when this changes. */
  key: string;
  note?: HTMLElement;
  hidden?: Element;
}

/** What is the same for every post in one look at the page. */
interface View {
  active: boolean;
  replies: boolean;
  focused: string | undefined;
  own: string | undefined;
}

interface Outcome {
  post: Post;
  result: Result | undefined;
  fate: Fate;
}

/** What the popup shows about this tab. */
export interface Report {
  /** Posts Dross judged, so that a clean feed doesn't look like a broken extension. */
  read: number;
  /** Posts the model hasn't answered for yet. */
  waiting: number;
  labelled: number;
  removed: { id: string; author: string; reasons: string[] }[];
}

class Dross {
  private readonly memory: Memory;
  /** Off until they are read. */
  private settings: Settings = { ...DEFAULTS, mode: "off" };
  private examples: Record<string, Example> = {};
  private reads = 0;
  private readonly drawn = new Map<Element, Drawn>();
  /** Posts the person chose to see. */
  private readonly shown = new Set<string>();
  /** The page changes far more often than a post does, so a score is kept until what it depends on changes. */
  private readonly scores = new Map<string, { key: string; result: Result }>();
  /** What the model makes of each text. "waiting" until the background page answers, and `undefined` if it can't. */
  private readonly learned = new Map<string, number | "waiting" | undefined>();
  /** Texts to ask about, one at a time, so that a long page in one tab doesn't hold up another. */
  private readonly questions = new Set<string>();
  private asking = false;
  /** The text the model is reading now. */
  private asked: string | undefined;
  private readonly read = new Set<string>();
  private readonly labelled = new Set<string>();
  /** Newest last. Folded posts are here too. */
  private readonly removed = new Map<string, { author: string; reasons: string[] }>();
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
    for (const note of document.querySelectorAll("dross-note")) note.remove();
    for (const hidden of document.querySelectorAll(`[${HIDDEN}]`)) hidden.removeAttribute(HIDDEN);
    this.observer.observe(document.documentElement, {
      childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ATTRIBUTES,
    });
    // Listen first, so that no change falls between reading and listening.
    onStorageChange(() => void this.readAll());
    void this.readAll();
    chrome.runtime.onMessage.addListener((message, _sender, reply) => {
      if (this.stopped) return;
      if (message.show) this.show(message.show);
      if (message.report) reply(this.report());
    });
    // Chrome doesn't tell a page that an extension was removed, and a page nobody touches never changes.
    this.check = setInterval(() => { if (!isInstalled()) this.stop(); }, CHECK);
  }

  private async readAll(): Promise<void> {
    const read = ++this.reads;
    try {
      const [settings, examples] = await Promise.all([readSettings(), readExamples()]);
      if (read !== this.reads) return;
      [this.settings, this.examples] = [settings, examples];
      this.scanSoon();
    } catch (error) {
      this.fail(error);
    }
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
    for (const [article] of this.drawn) this.undraw(article);
  }

  private report(): Report {
    const removed = [...this.removed].map(([id, post]) => ({ id, ...post })).reverse();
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
    const place = surface();
    const view: View = {
      active: this.settings.mode !== "off" && this.settings.surfaces[place],
      replies: place === "replies", focused: focusedId(), own: ownHandle(),
    };
    const posts = [...document.querySelectorAll(POST)].map((article) => ({ article, post: readPost(article) }));
    // X takes articles away, and also turns them into something else.
    const articles = new Set(posts.map(({ article }) => article));
    for (const [article] of this.drawn) if (!articles.has(article)) this.undraw(article);
    // Record every post first, so that all copies in a thread are judged alike.
    if (view.active) for (const { post } of posts) if (post) this.memory.add(post, post.id === view.focused);

    const outcomes = new Map<string, Outcome>();
    for (const { article, post } of posts) {
      const outcome = this.judge(article, post, view);
      if (!outcome) continue;
      // X can show one post twice. The one that is hidden most needs its way back.
      const before = outcomes.get(outcome.post.id);
      if (!before || FATES.indexOf(outcome.fate) > FATES.indexOf(before.fate)) outcomes.set(outcome.post.id, outcome);
    }
    for (const outcome of outcomes.values()) this.count(outcome);

    const ids = new Set(outcomes.keys());
    const readable = posts.flatMap(({ post }) => post ?? []);
    this.memory.tidy(readable);
    trim(this.scores, SCORES, ids);
    trim(this.removed, REMOVED, ids);
    const texts = new Set(view.active ? readable.map(({ text }) => text) : []);
    // Posts that left the page would hold up the ones on it.
    for (const text of this.questions) {
      if (texts.has(text) || text === this.asked) continue;
      this.questions.delete(text);
      this.learned.delete(text);
    }
    trim(this.learned, SCORES, texts);
  }

  private judge(article: Element, post: Post | undefined, view: View): Outcome | undefined {
    if (!post || post.author === view.own) {
      this.draw(article, "", "keep");
      return undefined;
    }
    const reply = view.replies && post.id !== view.focused;
    const result = view.active && !this.settings.allowed.includes(post.author) ? this.score(post, reply, view) : undefined;
    const fate = this.decide(post, result);

    const example = this.examples[post.id];
    const collecting = this.settings.collecting && fate !== "remove" && fate !== "fold";
    const key = JSON.stringify([post.id, post.text, fate, result?.reasons, collecting, example?.slop]);
    this.draw(article, key, fate, () => {
      const actions: Action[] = [];
      if (fate === "fold") actions.push({ name: "Show", label: `Show the post by @${post.author}`, run: () => this.show(post.id) });
      if (fate !== "keep") actions.push({ name: `Allow @${post.author}`, run: () => this.save({ allow: post.author }) });
      if (collecting) actions.push(...this.collectActions(post, reply, example));
      if (!actions.length) return undefined;
      const start = fate === "fold" ? "Folded: reads like" : "Reads like";
      return createNote(result && fate !== "keep" ? `${start} ${result.kind} · ${result.reasons.join(", ")}` : "", fate === "fold", actions);
    });
    return { post, result, fate };
  }

  /** Clear cases go. Uncertain ones get the gentler treatment one step down. */
  private decide(post: Post, result: Result | undefined): Fate {
    if (!result || result.verdict === "fine") return "keep";
    // The post someone opened stays open, and so does one they asked to see.
    if (this.settings.mode === "label" || isOpened(post) || this.shown.has(post.id)) return "label";
    const strong = result.verdict === "strong";
    if (this.settings.mode === "remove") return strong ? "remove" : "fold";
    return strong ? "fold" : "label";
  }

  private count({ post, result, fate }: Outcome): void {
    if (result) this.read.add(post.id);
    this.labelled.delete(post.id);
    if (!result || fate === "keep") {
      this.removed.delete(post.id);
      return;
    }
    this.memory.flag(post);
    if (fate === "label") {
      this.removed.delete(post.id);
      this.labelled.add(post.id);
    } else this.removed.set(post.id, { author: post.author, reasons: result.reasons });
  }

  /** Asks about a text once. Until the answer comes, the post stays as X made it, so that it isn't marked twice. */
  private ask(text: string): number | "waiting" | undefined {
    if (this.learned.has(text)) return this.learned.get(text);
    this.learned.set(text, "waiting");
    this.questions.add(text);
    void this.askAll();
    return "waiting";
  }

  private async askAll(): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    for (const text of this.questions) {
      if (this.stopped) break;
      this.asked = text;
      let late = false;
      const patience = new Promise<null>((done) => setTimeout(() => { late = true; done(null); }, PATIENCE));
      const answer: number | null = await Promise.race([chrome.runtime.sendMessage({ judge: text }), patience]).catch(() => null);
      // When the background page hangs, signals decide about the rest too, instead of each waiting its turn.
      for (const done of late ? [...this.questions] : [text]) {
        this.learned.set(done, answer ?? undefined);
        this.questions.delete(done);
      }
      this.scanSoon();
    }
    this.asked = undefined;
    this.asking = false;
  }

  private score(post: Post, reply: boolean, view: View): Result | undefined {
    const learned = this.ask(post.text);
    if (learned === "waiting") return undefined;
    const context = (reply ? CONTEXT.reply : 0)
      | (reply && this.memory.isEcho(post, view.focused) ? CONTEXT.echo : 0)
      | (this.memory.isCopied(post) ? CONTEXT.copied : 0)
      | (this.memory.isRepeatAuthor(post) ? CONTEXT.repeatAuthor : 0)
      | (post.replyHeavy ? CONTEXT.replyHeavy : 0);
    const key = `${context}|${this.settings.level}|${learned}|${post.text}`;
    const before = this.scores.get(post.id);
    if (before?.key === key) return before.result;
    const result = this.engine.score(post.text, context, this.settings.level, learned);
    this.scores.set(post.id, { key, result });
    return result;
  }

  private draw(article: Element, key: string, fate: Fate, make?: () => HTMLElement | undefined): void {
    const before = this.drawn.get(article);
    // X may move an article to another box, and then the old box must not stay hidden.
    const inPlace = (!before?.note || before.note.nextSibling === article) && (!before?.hidden || before.hidden.contains(article));
    if (before?.key === key && inPlace) return;
    this.undraw(article);
    const drawn: Drawn = { key };
    if (fate === "remove") {
      drawn.hidden = contentOf(article);
    } else {
      if (fate === "fold") drawn.hidden = article;
      const note = make?.();
      if (note) {
        article.before(note);
        drawn.note = note;
      }
    }
    drawn.hidden?.setAttribute(HIDDEN, "");
    this.drawn.set(article, drawn);
  }

  private undraw(article: Element): void {
    const drawn = this.drawn.get(article);
    drawn?.note?.remove();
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

  private collectActions(post: Post, reply: boolean, example: Example | undefined): Action[] {
    const save = (slop: boolean) => () => this.save({ example: { id: post.id, text: post.text, reply, slop } });
    return [
      { name: "Slop", label: "Save as an example of slop", pressed: example?.slop === true, run: save(true) },
      { name: "Fine", label: "Save as an example of a fine post", pressed: example?.slop === false, run: save(false) },
    ];
  }
}

/** The id goes away when the extension is removed or updated. */
function isInstalled(): boolean {
  return chrome.runtime?.id !== undefined;
}

new Dross(await Engine.load()).start();
