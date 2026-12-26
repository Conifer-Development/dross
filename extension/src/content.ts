// Runs on X: scores each post as it appears, then labels it, filters it or leaves it alone.
import { CONTEXT, Engine, type Result } from "./engine";
import { Memory } from "./memory";
import { createNote, type Action } from "./note";
import { focusedId, isOpened, ownHandle, POST, readPost, surface, type Post } from "./page";
import {
  changeSettings, onStorageChange, readExamples, readSettings, saveExample, type Example, type Settings,
} from "./settings";

const HIDDEN = "data-dross-hidden";

interface Drawn {
  /** What the note depends on. The post is drawn again only when this changes. */
  key: string;
  note?: HTMLElement;
}

class Dross {
  private readonly memory: Memory;
  private readonly drawn = new Map<Element, Drawn>();
  /** Posts the person chose to see. */
  private readonly shown = new Set<string>();
  private readonly labelled = new Set<string>();
  private readonly filtered = new Set<string>();
  private waiting = false;

  constructor(
    private readonly engine: Engine,
    private settings: Settings,
    private examples: Record<string, Example>,
  ) {
    this.memory = new Memory(engine);
  }

  start(): void {
    const style = document.createElement("style");
    style.textContent = `article[${HIDDEN}] { display: none !important; }`;
    document.documentElement.append(style);
    new MutationObserver(() => this.scanSoon()).observe(document.documentElement, {
      childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["aria-selected"],
    });
    onStorageChange(async () => {
      [this.settings, this.examples] = await Promise.all([readSettings(), readExamples()]);
      this.scanSoon();
    });
    chrome.runtime.onMessage.addListener((message, _sender, reply) => {
      if (message === "counts") reply({ labelled: this.labelled.size, filtered: this.filtered.size });
    });
    this.scanSoon();
  }

  private scanSoon(): void {
    if (this.waiting) return;
    this.waiting = true;
    requestAnimationFrame(() => {
      this.waiting = false;
      this.scan();
    });
  }

  private scan(): void {
    for (const [article, { note }] of this.drawn) {
      if (article.isConnected) continue;
      note?.remove();
      this.drawn.delete(article);
    }
    const posts = [...document.querySelectorAll(POST)].map((article) => ({ article, post: readPost(article) }));
    // Record every post first, so that all copies in a thread are judged alike.
    for (const { post } of posts) if (post) this.memory.add(post);
    for (const { article, post } of posts) this.judge(article, post);
  }

  private judge(article: Element, post: Post | undefined): void {
    const place = surface();
    const active = this.settings.mode !== "off" && this.settings.surfaces[place];
    if (!post || post.author === ownHandle()) return this.draw(article, "", undefined);

    const allowed = this.settings.allowed.includes(post.author);
    const reply = place === "replies" && post.id !== focusedId();
    const result = active && !allowed ? this.score(post, reply) : undefined;
    const found = result !== undefined && result.verdict !== "fine";
    if (found) this.memory.flag(post);

    const hide = found && result.verdict === "strong" && this.settings.mode === "filter"
      && !isOpened(post) && !this.shown.has(post.id);
    if (hide) this.filtered.add(post.id);
    else if (found) this.labelled.add(post.id);

    const example = this.examples[post.id];
    const collecting = this.settings.collecting && !hide;
    const key = [post.id, post.text, hide, found && result.reasons, collecting && String(example?.slop)].join("|");
    this.draw(article, key, () => {
      const actions: Action[] = [];
      if (hide) actions.push({ name: "Show", label: `Show the post by @${post.author}`, run: () => this.show(post) });
      if (found) actions.push({ name: `Allow @${post.author}`, run: () => this.allow(post) });
      if (collecting) actions.push(...this.collectActions(post, reply, example));
      if (!actions.length) return undefined;
      const start = hide ? "Filtered: reads like slop" : "Reads like slop";
      return createNote(found ? `${start} · ${result.reasons.join(", ")}` : "", hide, actions);
    }, hide);
  }

  private score(post: Post, reply: boolean): Result {
    const context = (reply ? CONTEXT.reply : 0)
      | (this.memory.isCopied(post) ? CONTEXT.copied : 0)
      | (this.memory.isRepeatAuthor(post) ? CONTEXT.repeatAuthor : 0);
    return this.engine.score(post.text, context, this.settings.level);
  }

  private draw(article: Element, key: string, make: (() => HTMLElement | undefined) | undefined, hide = false): void {
    const before = this.drawn.get(article);
    const inPlace = !before?.note || before.note.nextSibling === article;
    if (before?.key === key && inPlace) return;
    before?.note?.remove();
    article.toggleAttribute(HIDDEN, hide);
    const note = make?.();
    if (note) article.before(note);
    this.drawn.set(article, note ? { key, note } : { key });
  }

  private show(post: Post): void {
    this.shown.add(post.id);
    this.filtered.delete(post.id);
    this.scanSoon();
  }

  private allow(post: Post): void {
    void changeSettings({ allowed: [...new Set([...this.settings.allowed, post.author])] });
  }

  private collectActions(post: Post, reply: boolean, example: Example | undefined): Action[] {
    const save = (slop: boolean) => () => {
      const saved = { id: post.id, text: post.text, reply, slop };
      this.examples[post.id] = saved;
      void saveExample(saved);
      this.scanSoon();
    };
    return [
      { name: "Slop", label: "Save as an example of slop", pressed: example?.slop === true, run: save(true) },
      { name: "Fine", label: "Save as an example of a fine post", pressed: example?.slop === false, run: save(false) },
    ];
  }
}

const [engine, settings, examples] = await Promise.all([Engine.load(), readSettings(), readExamples()]);
new Dross(engine, settings, examples).start();
