# Changelog

## 0.8.1 (not released)

- **Everything runs on your device again.** The option to ask a server for a second look is gone from the popup, and Dross no longer asks
  for permission to reach other sites. If you had it on, it stops with this version.

## 0.8.0 (not released)

- **A new look.** The popup, the notes on X and the icon now use Conifer's colors, lettering and mark.
- **Reads long posts to the end.** X cuts them at "Show more", and Dross only read the part before it. It now reads all of the text,
  which X has already loaded. On 264 long slop posts, reading everything marked 94% instead of 80%, and removed 74% instead of 46%.
  It also marks more long posts that are fine: 61% instead of 49% of 344 that were picked for being hard to judge.

## 0.7.0 (not released)

- **Ask for a second look.** If you run a Dross judge, you can send it unsure public posts and up to five earlier public
  posts by the same author. This starts off and is separate from sending marks. There is no hosted judge yet.

## 0.6.0 (not released)

- **Mark posts yourself.** Press the tilted square under a post to call it slop, or "Not slop" on one Dross got wrong. That post
  and copies of it follow your word at once, and its author's other posts lean your way.
- **Dross learns your taste.** When several of your marks have something in common, it judges other posts of that kind your way too.
  This happens on your device, and you can undo any mark.
- **Help train it, if you like.** Dross asks once whether to send your marks. It never sends anything else you read, or posts from
  locked accounts. Turning it off deletes what you sent.
- **A simpler popup.** It shows what each cleaned-up post said, with "Show" and "Not slop" next to it. Dross now has an on/off
  switch, and "Balanced" is the only strictness.

## 0.5.0 (not released)

- **Marks a third as many good posts.** Balanced marked 20% of them on posts it hadn't seen, and now marks 7%. It still catches 86% of
  the slop there, down from 91%.
- **How a post looks no longer counts against it.** Lists, emoji, hype words and one-line paragraphs only appear as reasons.
- **Every setting is gentler.** Balanced is the one to use. Strict catches hardly more slop and marks twice as many good posts.
- **About twice as fast, with half the memory.** The posts on your screen are read first.


## 0.4.0 (not released)

- **Catches far more.** A new model, taught by a large language model on posts from 2026, reads each post on your device. On
  posts it hadn't seen, Dross marks about 8 in 10 slop posts, where 0.3.0 marked 5 in 10.
- **Fewer wrong calls from phrases.** A stock phrase in a post that otherwise reads fine no longer folds it.
- **The download grows to about 28 MB,** and the model takes about 90 MB of memory, once per browser.
- **Works on X's new website too.** X is moving people to it country by country, and older versions of Dross do nothing there.
- **Every hidden post can come back.** The popup lists all of them, however many there are. Dross also puts the page back by itself
  if something in it breaks, or when you remove it.
- **A broken download can't damage an installed copy.** The Linux installer checks every file first.
- **Settings no longer overwrite each other** when you change them in two tabs at once.
- **Still weak on technology posts.** About 1 in 12 fine ones gets marked, mostly folded into a line you can open.

## 0.3.0 (not released)

- **Dross now learns.** A small model, trained on real posts, reads the whole post and works beside the signals. It catches
  far more farming and spam than the phrase lists did. It runs on your device and adds about 65 KB.
- **Updates by itself.** Copies from the Linux installer fetch new releases from GitHub.
- **The popup says how many posts Dross read,** so a clean feed no longer looks like a broken extension.

## 0.2.0 (not released)

- Removes clear cases by default and folds the rest. Everything removed is listed in the popup.
- Looks for engagement farming: question and greeting posts, reply farms, milestones, hype and sales pushes.
- Installs on Linux with no clicks, starts in X tabs that are already open, and leaves nothing behind when removed.

## 0.1.0 (not released)

- Labels or filters posts that read like slop on For You, in replies and in search.
