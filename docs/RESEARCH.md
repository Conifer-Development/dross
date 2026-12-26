# Research

Checked on 26 December 2026.

## Summary

1. There are plenty of slop filters for X. I found none that is open source, scores the writing on your device, and
   publishes how often it hides good posts.
2. Nobody can reliably tell whether a single post was written by AI. Posts are too short. Dross should judge whether a
   post reads like slop or behaves like spam, and combine several signals.
3. Blood works for the scoring engine: it ran in real Chromium and Firefox extensions. Rattle can't run in a browser.
4. Hiding posts on the page carries much less risk under X's terms than blocking accounts or calling X's endpoints.

## What exists

| Tool | How it decides | Post text leaves the device | Source | Reach |
|---|---|---|---|---|
| [Control Panel for Twitter](https://github.com/insin/control-panel-for-twitter) | Interface rules, muted words. No slop scoring | Not checked | Public, MIT on Firefox's store | 55,824 daily Firefox users, 4.7 stars, 2,750 GitHub stars |
| [Blue Blocker](https://github.com/kheina-com/Blue-Blocker) | Blocks paid verified accounts through X's internal endpoints | Not checked | MPL-2.0 | 3,869 daily Firefox users, last updated June 2025 |
| [Slop Blocker](https://chromewebstore.google.com/detail/slop-blocker-ai-feed-filt/cmbihiakbbhgdjefapgpfbelhkgpalfp) | Cloud model plus rules | Yes, with author and handle | Not stated | 4 users |
| [FeedWeed](https://chromewebstore.google.com/detail/feedweed-hide-tweets-post/baoddhpncikopgfjiemdpebkadefpacc) | Cloud model sorts by topic | Yes, text only | Not stated | Not stated, paid |
| [GrokBlock](https://chromewebstore.google.com/detail/grokblock-%E2%80%93-kill-ai-spam/cgaoccmieaaamhdgagnpblecebepgmpj) | Known AI accounts, Grok buttons | No, by its own account | Not stated | 341 users |
| [X AI Slop Cleaner](https://addons.mozilla.org/en-US/firefox/addon/x-ai-slop-cleaner/) | X's AI labels, shared list of flagged accounts | Not checked | MPL-2.0 | 17 daily users |
| [SlopMuter](https://github.com/diragb/slopmuter-extension) | Lists of accounts | Not checked | MIT | 3 stars, quiet since February 2026 |

PureFeed and No Clankers also exist, but their sites couldn't be read. Chrome user counts for the two biggest
tools weren't checked.

What to take from them:

- **Collapse, label or remove.** Slop Blocker offers all three and starts with labels only.
- **Control Panel for Twitter proves the reach is possible.** One codebase covers Chrome, Firefox, Firefox for Android
  and Safari on Mac and iPhone. It is also the best guide to X's page structure. X changes its page often: the project
  shipped three releases in December.
- **Shared account lists need moderation.** A group can flag someone they dislike. Leave them out of the first version.

## Slop identifiers

| Source | What it offers | Can we use it? |
|---|---|---|
| [FeedHive AI Slop Detector](https://github.com/FeedHive/ai-slop-detector) | 120 patterns as JSON, 15 of them for social posts (hook formulas, "Read that again", hashtag walls) | Yes, MIT. Best starting point |
| [Slop Sans](https://github.com/context-dot-dev/slopsans) | Font that underlines clichés: 165 of 215 test phrases found in full, 2 of 217 clean sentences flagged | Ask first. The repo has no overall license |
| [Slop Sans Everywhere](https://github.com/NousResearch/slop-sans-extension) | Puts that font on every page | MIT code around the same font |
| [Distil AI Slop Detector](https://github.com/distil-labs/distil-ai-slop-detector) | 270M model that runs in the browser | Not as it is. 242 MB, trained on essays, and its 100% score is on that same essay data |

FeedHive makes the right point: one pattern is normal in human writing, and several together read as slop.

## What detection can do

**AI detectors fail on short text.** [How Short Is Too Short?](https://arxiv.org/abs/2611.10901) measured the share of AI
text caught when 5% of human text is wrongly flagged:

| Length | Binoculars, the best of three detectors |
|---|---|
| 10 tokens | 10.5% |
| 50 tokens | 21.6% |
| 100 tokens | 29.3% |
| 200 tokens | 59.1% |

A 280-character post is roughly 60 tokens (my estimate). The tests used Wikipedia, news and reviews, not X posts, and
didn't include trained classifiers. The authors recommend that no decision about a person rest on a short-text detector.

**People disagree about slop.** In [Measuring AI "Slop" in Text](https://arxiv.org/abs/2509.19163), three trained
annotators barely agreed on which texts were slop (Cohen's kappa from -0.12 to 0.11), and leading language models did
no better at matching them. Those were news articles and search answers, not posts. The filter must adapt to each user.

**Published accuracy is hard to trust.** [A survey of 21 bot detection papers](https://arxiv.org/abs/2612.16595) found
that none gave the share of bots caught at a stated rate of wrongly flagged humans. Dross should publish exactly that.

## X's rules

From [X's terms](https://x.com/en/tos), read on 26 December 2026:

- "crawling or scraping the Services in any form, for any purpose without our prior written consent is expressly
  prohibited"
- Access is only allowed through "currently available, published interfaces".
- Damages of $15,000 per million posts apply above one million posts requested or viewed in 24 hours.

From the [developer guidelines](https://docs.x.com/developer-guidelines): "Non-API automation (scraping, browser
automation) results in permanent suspension."

I found no rule about extensions that only change how a loaded page looks. My reading is that hiding posts locally is
low risk, and that automatic blocking or calling X's endpoints is high risk. This is not legal advice. X's help page on
automation refused to load, so it is unread.

## Blood, Rattle and Boat

**Blood: yes, for the scoring engine.** It compiles to WebAssembly. It can't replace all the JavaScript, because browsers
only give extensions JavaScript access to the page, so a thin layer stays in TypeScript. Blood is pre-alpha and
breaks compatibility between versions, so the version stays pinned.

I tested this in a Boat sandbox with a six-phrase scorer ([`spike/`](../spike)):

| Browser | Page policy | Scoring in the page script | Scoring in the background script |
|---|---|---|---|
| Chromium 161 | X's real policy | Works | Works |
| Chromium 161 | Blocks every script | Works | Works |
| Firefox 162 | X's real policy | Works | Works |
| Firefox 162 | Blocks every script | Works | Works |

The module is 21 KB, or 8 KB compressed. A post took 2 to 9 microseconds, though a full engine will do more work. The
test page copied X's security policy. It wasn't X itself. Safari and Firefox for Android are untested.

**Rattle: not in the product.** [Rattle](https://github.com/anthropics/rattle) only builds x86-64 Linux programs, so it
can't produce anything a browser runs. Its authors call it an unmaintained research preview that shouldn't be
deployed. It could later prove a small reference version of the scoring arithmetic, to test the Blood engine against.
That proof wouldn't cover the WebAssembly people run, so Dross couldn't be called "formally verified".

**Boat: yes.** It runs builds and browser tests. It has no Safari, which needs a Mac.
