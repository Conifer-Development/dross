# Measurements

Version 0.8.1, 29 December 2026. The local model and cut-offs are unchanged since 0.5.0. "Marked" includes removed posts.

## How much slop Dross catches, and what it gets wrong

Three AI readers (Opus, Astra and Neon) applied the [classification criteria](COMPASS.md) to the text of
823 public English posts from 2026 held out of training. At least two readers classified 105 posts as slop.
Of the 718 remaining posts ("fine"), 511 were "good", meaning at least two readers found no weakness.

The set was drawn to hold more hard cases, then weighted back to an ordinary mix, where 10% is slop. About three quarters of that mix
is technology, because that is where Dross did worst. Half the posts are shorter than 245 characters and nine in ten shorter than 830.

The table covers decisions on the device.

**Experimental review range.** On 24,000 random posts from 2026, the local model and the combined large models
(Gemma 31B and Qwen 27B) disagreed on 1 in 16 verdicts. Local scores between -2 and 4 covered about 1 in 5 posts
and 96% of disagreements. The narrower range of -1 to 3 covered 1 in 10 posts and only a third of cases flagged
by the large models alone. The wider range covered three quarters of those cases. This measures agreement.
The next section compares verdicts with reader judgments.

| Strictness | Version | Slop marked | Slop removed | Fine posts marked | Good posts marked | Good posts removed |
|---|---|---|---|---|---|---|
| Relaxed | 0.4.0 | 89% | 76% | 20% | 14% | 4.6% |
| | **0.5.0** | 67% | 44% | 6.7% | 4.2% | 1.7% |
| **Balanced, the default** | 0.4.0 | 91% | 87% | 28% | 20% | 6.9% |
| | **0.5.0** | **86%** | **57%** | **11%** | **6.6%** | **2.4%** |
| Strict | 0.4.0 | 91% | 89% | 35% | 27% | 17% |
| | **0.5.0** | 88% | 67% | 20% | 14% | 4.3% |

For Balanced, the true figures are probably between 75 and 97% of slop and 4 and 10% of good posts. About half of what it marks is
slop. Strict catches hardly more than Balanced and marks twice as many good posts.

**Signal changes.** Version 0.4.0 used low cut-offs and penalized lists, hype words and one-line paragraphs.
Across 2,372 posts judged by the current criteria, these signals appeared as often in good posts as in slop.
Retraining on those 2,372 posts showed no improvement beyond chance on held-out posts, so the model stayed unchanged.

**Cut-off selection.** One reader per post judged 793 separate posts from other authors excluded from training.
The 823 test posts were evaluated once after fixing the cut-offs. Since 0.6.0, all users have Balanced.

**Excluded result.** Version 0.4.0 detected 97% of slop in an earlier test of 500 posts. This estimate was
optimistic because the posts came from the pool used to train the model to reproduce a larger model's scores.

**What this doesn't show:**

- **Human preferences.** AI readers judged these posts, not people. They agreed on 92 to 94% of posts (Cohen's
  kappa 0.66 to 0.75).
- **Other languages.** The model and the phrases only know English.
- **Posts under three words.** The model leaves those to the signals.

**By the older rules.** Two sets of 1,200 unseen posts were judged before the compass, by [different rules](../tools/train/rubric.md)
and with less technology in them. By those, Balanced 0.4.0 marked 77% and 81% of the slop and 4 to 5% of the fine posts. With
the new cut-offs the model marks 52% and 54%, and about 1%. So part of what the old rules called slop now stays.

[Training instructions](../tools/train/README.md) describe the procedure. The posts belong to their authors and are excluded from the repository.

## With a second look

**Standard builds exclude server review since 0.8.1.** Only the "on the device only" row describes the current extension.

Measured once, on 4,226 public English posts from 2026 that no model here learned from. 650 are slop. The
two large models, their cut-offs and this way of counting were fixed before they read these posts. Half the posts are shorter than 208
characters and nine in ten shorter than 613. All numbers are for Balanced with removing turned on. 95% ranges are in brackets.

| | Slop marked | Slop removed | Fine posts marked | Fine posts removed | Of marked posts, slop |
|---|---|---|---|---|---|
| On the device only | 83% (76-88) | 57% (49-65) | 6.4% | 2.1% | 36% (31-42) |
| **With a second look at 1 post in 5** | 85% (78-90) | **75%** (69-82) | **1.9%** | **0.8%** | **66%** (60-71) |
| Large models on every post | 89% (85-92) | 79% (73-84) | 2.1% | 0.8% | 66% (59-71) |

Server review reduced false positives. The estimated increase in slop marked was 2 points, with a range of -2 to 6,
so the direction of that change is uncertain. "Fine" includes posts one reader called slop. Of 1,183 posts where
readers found no weakness, local scoring marked 3.1% and removed 1.1%. Server review marked 0.2% and removed 0.07%.

**Each model alone, for the same number of mistakes.** The table above uses each model's own cut-off. This one moves the cut-off until a
given share of fine posts is marked, on the same 4,226 posts, and shows how much of the slop is found then. No cut-off was chosen from it.

| Fine posts marked | 0.5% | 1% | 2% | 3% | 5% | 10% |
|---|---|---|---|---|---|---|
| Model on the device | 27% | 35% | 56% | 65% | 79% | 88% |
| Two large models | 71% | 83% | 89% | 92% | 96% | 99% |

**How it was counted.** Four sets of posts, each weighted to an ordinary mix, with 4.3% slop overall. Three were judged from the text alone by
Opus, Neon and Astra, where two votes make slop. The fourth was judged by Opus and Neon, who also saw the post's surroundings. Here the large models got
the text and the number of pictures. On the fourth set, adding quotes and up to five earlier posts by the author caught 2 points more slop.

**Limitations.** Opus and Neon supplied training labels for the large models and judged test posts, which may
inflate agreement. No human has checked the verdicts. The newest posts date to July 2026. In one experiment,
accuracy declined on newer posts without further training. For one of the four sets, the small model trained on
other posts by the same authors, which may inflate its scores. The large models saw none of those authors.
The evaluation excludes the newer X site, where server review does not work.

## Long posts

The preceding tables use full text. X shows about 280 characters before "Show more". Before 0.8.0, Dross
scored only visible text, which reduced detection on the timeline. The table compares both versions of the
same 608 long posts on Balanced.

| Posts over 280 characters | On the device, cut | Whole | Large models, cut | Whole |
|---|---|---|---|---|
| Slop marked, of 264 | 80% | 94% | 81% | 98% |
| Slop removed | 46% | 74% | 64% | 83% |
| Fine posts marked, of 344 | 49% | 61% | 26% | 26% |
| Fine posts removed | not counted | not counted | 14% | 8% |

These deliberately difficult examples isolate the effect of truncation. Their absolute rates do not represent
a typical feed. Full text improves detection and also increases local false positives. Two AI readers agreed
on every example. In a separate feed sample, X truncated 64 of 216 posts.

## One real feed

On 27 December 2026, one AI reader (Opus) classified 197 posts from a signed-in For You feed as 24 slop and 173 fine.
Another 17 were inconclusive. The reader worked before the criteria were finalized and without seeing Dross verdicts.
The feed focused on technology and startups.

| Strictness | Slop marked, 0.4.0 | 0.5.0 | Fine marked, 0.4.0 | 0.5.0 |
|---|---|---|---|---|
| Relaxed | 11 of 24 | 6 | 7 of 173 | 1 |
| Balanced | 13 of 24 | 10 | 20 of 173 | 2 |
| Strict | 20 of 24 | 11 | 42 of 173 | 7 |

Detection was lower on this feed. Most misses lacked a direct request, including alarmist claims, "this is insane"
openers and secondhand business stories.

## What marks teach

The simulation used labels from the sets above. Long-term usage data was unavailable.

**Unrestricted learning increased false positives.** An earlier approach adjusted scores for any post similar
to a marked example. It learned from errors on one half of the feed and was evaluated on the other half.
It caught 14 of 24 slop posts compared with 10 on Balanced, while marking 17 of 173 fine posts compared with 2.

Dross now limits new positive classifications to 2% of 919 ordinary posts. The adjustment must also correct
at least a quarter of held-out errors.

| Who marks | Slop, or that subject, marked: before → after | Other posts marked: before → after |
|---|---|---|
| The real feed, about 8 mistakes | 10 → 10 of 24 | 2 → 3 of 173 |
| Someone who agrees with the compass, 30 mistakes | 80 → 80% | 11 → 11% |
| The same, marking only missed slop, 30 marks | 80 → 85% | 11 → 17% |
| Someone tired of crypto, 20 marks | 50 → 69% | 8 → 11% |
| Someone tired of crypto, 5 marks | 50 → 50% | 8 → 9% |
| Someone tired of politics, or of AI, 20 marks | no change | no change |

- Adjustments helped on narrow subjects and rarely changed verdicts on broad ones.
- Results average 6 simulated users (40 for the feed). Choosing the limits on the evaluation data may inflate the estimates.
- **Subjects were found by keywords,** which miss some posts and catch others.

**Authors.** Among 3,165 judged posts, 297 authors had two or more. Of posts that read as slop, 45% were slop. It was 15 of 23
when Dross had missed another post by that author, and 21 of 71 when it had wrongly marked one. So a mark moves the
author's other posts by 0.8, up to 1.6. The samples for these estimates are small.

## The best posts, old and new

Posts with at least 6 to 20 times their author's usual likes, studied for the compass. No reader checked each one, and some
are liked slop, so 0% isn't the goal.

| Best posts | Balanced, 0.4.0 | Balanced, 0.5.0 | Strict, 0.5.0 |
|---|---|---|---|
| 2008 to 2016 | 22% | 5% | 13% |
| 2017 to 2022 | 13% | 3% | 7% |
| 2026 | 6% | 3% | 4% |
| Technology, 2025 to 2026 | 20% | 9% | 15% |

Three readers judged another 200 such posts and found 199 fine. Balanced marked 21 of those in 0.4.0 and marks 3 now. It removes none.

`tests/posts.mjs` uses synthetic regression cases, including one known miss. These cases do not measure accuracy.

## Speed and size

The model is a 27.5 MB file inside the extension. It runs once per browser, in the background. Unpacked, it takes about 48 MB of
memory, where 0.4.0 took 89. It stays loaded for about 30 seconds after the last post, and takes about 0.1 seconds to load again.
On a laptop, a post of 60 characters takes 13 ms, one of 280 takes 45 ms and one of 600 takes 107 ms, about half of what 0.4.0 took.
Visible posts take priority and remain unchanged pending a verdict. With 300 posts, a frame took 17 ms
in Chromium and Firefox, close to the frame interval of a 60 Hz display.

The engine gives the same answers as PyTorch to within 0.3 on posts written for the test, on a scale where the cut-offs are
0.85 or more apart. The difference comes from storing the model in 8 bits.

## Copied posts

Dross calls two posts copies when their 64-bit fingerprints differ in at most 8 bits. Among about 131 million pairs of
the 16,489 English tweets in the public [TweetEval](https://github.com/cardiffnlp/tweeteval) sets, roughly 40 were that close. Most of the pairs sampled were real copies. One pair at 9 bits and one at 10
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

- **Own posts on the newer site.** The older site identifies the signed-in user through a menu link.
  The newer signed-in layout is unverified. Dross may mark the user's own posts there. "Allow" prevents this.
- **The For You and Following tabs on the newer site** are read by their order and role, as on its profile pages. That is untested.
- **Long posts, if X changes how it keeps them.** Dross reads the text behind "Show more" from what X has loaded. If it can't find it, it
  reads the part on the page, as it did before 0.8.0, and misses bait at the end. It does the same
  for a post X shows translated, because X keeps only the original in full.
- **Posts from locked accounts** are recognized by X's lock sign, or by a repost button that is off. If neither can be read, the mark
  isn't sent. On X itself this is only checked for open accounts, on the newer site.
- **Not tested:** 0.6.0 on X while signed in, Edge, Brave, Safari, Firefox for Android.
