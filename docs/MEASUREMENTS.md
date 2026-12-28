# Measurements

Version 0.4.0, 26 December 2026.

## How much slop Dross catches

Two sets of 1,200 public English posts from 2026. Three AI readers (Opus, Astra and Neon) judged every post from its text
alone. Two or three votes make it slop, none make it fine. Posts with a single vote are left out of the table. Neither set
was used for training or for choosing cut-offs. The authors of the second set aren't in the training data at all.

- **First set:** an even draw, with extra posts about technology and some replies. 83 slop, 1,083 fine. Half are shorter
  than 219 characters and nine in ten shorter than 847.
- **Second set:** drawn to hold more slop, then weighted back to an ordinary mix, where about 8% is slop. 318 slop, 809 fine.
  Half are shorter than 229 characters and nine in ten shorter than 621.

| Strictness | Set | Slop marked | Slop removed | Fine posts marked | Fine posts removed |
|---|---|---|---|---|---|
| Relaxed | first | 65% | 41% | 2.1% | 0.7% |
| | second | 70% | 45% | 2.2% | 0.7% |
| **Balanced, the default** | first | **77%** | **54%** | **4.8%** | **0.9%** |
| | second | **81%** | **56%** | **4.0%** | **1.3%** |
| Strict | first | 82% | 67% | 7.9% | 3.4% |
| | second | 88% | 76% | 6.5% | 2.8% |

"Marked" counts removed posts too. With 83 slop posts, the first set's figures can be about 9 points off either way.

**0.3.0 was worse than this page said.** It claimed 59% of slop and 1.8% of fine posts, measured on posts from 2024. On the
first set above it marks 49% of the slop and 5.4% of the fine posts.

**By subject, first set, Balanced:**

| | Slop marked | Fine posts marked |
|---|---|---|
| General | 72% | 3.9% |
| Technology | 86% | 8.2% |
| Replies | 1 of 2 | 1.0% |

Technology is the weak spot. Launches, advice and product news share their form with farming, and every model tried marked
more of the fine ones, including the largest.

**What this doesn't show:**

- **What you would call slop.** AI readers judged these posts, not people. Two of them agreed well with each other (Cohen's
  kappa 0.75 to 0.81), but the same kind of readers also taught the model.
- **Other languages.** The model and the phrases only know English.
- **Posts under three words.** The model leaves those to the signals.

**Copies between training and test.** 29 test posts share at least half their wording with some training post, mostly from
accounts that fill in a template. None of those were among the posts readers judged for training. Without them the figures
for Balanced move by at most half a point.

[tools/train](../tools/train/README.md) repeats the training and these numbers. The posts aren't in the repo, because they
belong to their authors.

## One real feed

77 posts were read off one For You feed in Chrome on 26 December 2026. I judged them and so did two AI readers, and 13 came
out as slop by two votes of three. Balanced marks 7 of the 13 and removes 3. It also marks 8 of the other 64 and removes 1.
So this feed is harder than the test sets: it is mostly about technology and startups. Version 0.3.0 marked 7 and 1, but its
cut-offs were chosen with this feed in view.

## Old tweets

3,000 tweets drawn at random from 16,489 English ones in the public
[TweetEval](https://github.com/cardiffnlp/tweeteval) sets, written years before chatbots.

| Strictness | Marked in any way | Of those, removed |
|---|---|---|
| Relaxed | 151 (5.0%) | 54 (1.8%) |
| Balanced, the default | 234 (7.8%) | 86 (2.9%) |
| Strict | 354 (11.8%) | 186 (6.2%) |

Version 0.3.0 marked 1.7% of the full set on Balanced and removed 0.2%. I read 45 of the marked ones. About 25 were ads,
hashtag walls, slogans, follow requests or porn. About 20 should have been left alone, often short posts with a hashtag.
Repeat it with `node tools/measure.mjs posts.txt`, one post per line.

`tests/posts.mjs` holds posts written for the test: ones Dross should mark, ones it should leave alone, and one miss it is
known to make. They say what Dross is for and not how well it does.

## Speed and size

The model is a 27.5 MB file inside the extension. It runs once per browser, in the background. Unpacked, it takes about 90 MB of
memory. A post takes about 25 to 60 ms, and it stays as it is until the answer comes. The page itself keeps
its pace: with 300 posts on it, a frame took 17 ms in Chromium and Firefox, the normal pace of a 60 Hz screen.

The engine gives the same answers as PyTorch to within 0.3 on posts written for the test, on a scale where the cut-offs are
0.65 or more apart. The difference comes from storing the model in 8 bits.

## Copied posts

Dross calls two posts copies when their 64-bit fingerprints differ in at most 8 bits. Among about 131 million pairs of
those tweets, roughly 40 were that close. Most of the pairs sampled were real copies. One pair at 9 bits and one at 10
were not, which is why the limit is 8.

Changing one word moves a fingerprint by 7 bits at the median, so a spammer who rewrites a few words gets through.
Repeat it with `node tools/copies.mjs posts.txt`.

## Browsers

X has two websites. The older one is what signed-in people have used until now. X rebuilt it in 2026, moved signed-out visitors
over first, and is [moving everyone else one country at a time](https://pasqualepillitteri.it/en/news/32834/x-rebuilds-web-app-first-post-2-7-seconds).
The two share almost no markup. Dross reads both.

`npm test` passes in Chromium 161, Firefox 162, and Chrome 116 and 151, on a page built like the older site and one built like
the newer, under a stricter security policy than X's. Before Chrome 159, the engine for the signals only starts on pages that
allow WebAssembly. Both of X's sites allowed it on 27 December 2026. If X stops, Dross does nothing in those versions.

**On X itself,** signed out, on 27 December 2026: Dross read every text post that loaded on three profiles and one post page,
labelled, folded and removed some on Strict, in light and dark, with no errors. Signed out,
X shows five posts or fewer on each page.

The Linux installer was tested in Google Chrome 158 and 159: install, update and removal, each from a normal start with no clicks.
Chrome fetched a newer version by itself from a stand-in for the releases page and used it from the next start. A package with a
file missing is refused, and the installed copy stays.

**Known gaps:**

- **Your own posts on the newer site.** Dross knows you from a menu link on the older site. It hasn't seen the newer site signed
  in, so there it may mark your own posts. "Allow" on one of them stops that.
- **The For You and Following tabs on the newer site** are read by their order and role, as on its profile pages. That is untested.
- **Long posts.** X cuts them at "Show more". Dross only sees the part on the page, so bait at the end is missed.
- **Not tested:** 0.4.0 on X while signed in, Edge, Brave, Safari, Firefox for Android.
