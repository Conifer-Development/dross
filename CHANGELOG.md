# Changelog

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
