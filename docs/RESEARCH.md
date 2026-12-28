# Research

Checked on 26 December 2026.

## Summary

1. There are plenty of slop filters for X. I found none that is open source, scores the writing on your device, and
   publishes how often it hides good posts.
2. Nobody can reliably tell whether a single post was written by AI. Posts are too short. Dross should judge whether a
   post reads like slop or behaves like spam, and combine several signals.
3. Blood works for the scoring engine: it ran in real Chromium and Firefox extensions. Rattle can't run in a browser.
4. X already scores posts for slop and can drop flagged accounts from recommendations. In the code it published, the score
   skips replies and isn't used in ranking, so a filter on your side still has work to do.
5. Hiding posts on the page carries much less risk under X's terms than blocking accounts or calling X's endpoints.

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

## What X's own algorithm does

From [xai-org/x-algorithm](https://github.com/xai-org/x-algorithm) at commit 303c941 (24 December 2026). The spam, slop,
label, visibility and ranking code was read. Model training and serving, clustering and rule-engine plumbing were only
searched for keywords. X's older repository was not read. X left out the prompts and replaced real thresholds with
placeholders, so this shows the design, not the live settings.

- **X gives posts a `slop_score`.** The annotator that produces it skips replies (`grox/flows/upa/task_filter.py`).
- **Slop can earn a label.** `llm_slop_user` marks an account for 7 days and `llm_slop_post` marks a post for 30
  (`abuse-enforcement-service/service-lib/rules/`). An account marked this way drops out of recommendations, but people
  who follow it still see its posts.
- **Copied text is acted on in search only,** not in feeds or replies.
- **Ranking doesn't use slop.** No slop or spam input was found in the ranking of ordinary posts. It adds up predicted
  actions, and rewards replies (weight 5), quotes (7) and shares by copied link (20) far more than likes (0.7). That is
  what engagement bait asks for.
- **Your own signals weigh a lot.** "Not interested" (-62) and mute (-59) each outweigh many likes. Dross never presses
  them for you, but they are worth using by hand.

What Dross took from it: ignore a single match when looking for coordinated spam, do nothing when data is missing, and
ask for a minimum of evidence. Copied replies are where X's published code does least, so Dross covers them.

## Slop identifiers

| Source | What it offers | Can we use it? |
|---|---|---|
| [FeedHive AI Slop Detector](https://github.com/FeedHive/ai-slop-detector) | 120 patterns as JSON, 15 of them for social posts (hook formulas, "Read that again", hashtag walls) | Yes, MIT. Best starting point |
| [Slop Sans](https://github.com/context-dot-dev/slopsans) | Font that underlines clichés: 165 of 215 test phrases found in full, 2 of 217 clean sentences flagged | Ask first. The repo has no overall license |
| [Slop Sans Everywhere](https://github.com/NousResearch/slop-sans-extension) | Puts that font on every page | MIT code around the same font |
| [Distil AI Slop Detector](https://github.com/distil-labs/distil-ai-slop-detector) | 270M model that runs in the browser | Not as it is. 242 MB, trained on essays, and its 100% score is on that same essay data |

[Context.dev](https://context.dev) made Slop Sans. Besides its phrase rules it has a small model that scores passages, based
on EcoGPT's DualDet v3. By its own tests that model catches 91.3% of AI text with 1% false alarms. It wants at least 45 words,
which most posts don't have, and an outside test by Sulat found that politely asking a chatbot to write differently gets
most text past it. Dross uses none of its code or lists.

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

## What people complain about, December 2026

X's pages refused my tools, so I read posts only as search snippets, and picked complaints rather than counting them.

| Complaint | Source | What Dross looks for |
|---|---|---|
| Paid posts that don't say so, and countdown sales | [signüll](https://x.com/signulll/status/2133061627578569057), [an example](https://x.com/Nishanttiwaari/status/2135267909496942984) | Sales wording, such as "grab your spot" |
| Gushing replies from bots | [AbhinavXJ](https://x.com/AbhinavXJ/status/2130342457984569465), [Gergely Orosz](https://x.com/GergelyOrosz/status/2125597153653326096) | Praise with nothing in it |
| Replies that summarise the post and end in a question | [Clairvoyance AI](https://clairvoyanceai.com/blog/ai-slop-is-ruining-x) | A reply that mostly reuses the post's words |
| Clickbait and reposts from aggregators | [Tesorb](https://tesorb.com/x-creator-payout-overhaul-engagement-farming/) | Hype wording, sirens, copied text |
| Viral video crowding the feed | [Matt Smith](https://mattcasmith.net/2026/01/18/x-algorithm-lists) | Nothing yet |

**Engagement farming** has a small set of formats: open questions, "drop your link", "comment GUIDE", greetings, follower
milestones and "wrong answers only". Guides that teach it
([RedReplier](https://redreplier.com/blog/engagement-farming),
[SuperX](https://superx.so/blog/twitter-post-examples), [Supabird](https://supabird.io/articles/twitter-post-examples)) and
one that criticises it ([Oznaka](https://oznaka.ai/blog/engagement-farming)) list the same ones.

Oznaka compared one farmed account with one ordinary account and found about 1.06 likes per reply against 9.3. It calls
that "one comparison, not a study". Dross uses it carefully: 20 or more replies with fewer than two likes each counts as
one signal, and a second is needed before anything is removed. Heated arguments have the same shape.

X's published code has labels for posts that push replies, shares and clicks
(`home-mixer/scorers/vm_ranker_engagement_labels.rs`). Third parties say X switched them on
[around 4 December](https://x.com/ThePeterMick/status/2131669636710101450). I couldn't confirm that.

## A learned model

Phrase lists only find slop that uses the listed phrases. On real posts they caught one in twenty. These are the ideas tried
on 26 December 2026, scored by how often a slop post ranks above another one (50% is guessing):

| Idea | Posts it hadn't seen | One real feed |
|---|---|---|
| Learn how clickbait headlines are built ([Webis Clickbait-17](https://webis.de/data/webis-clickbait-17.html)) | 88% on headlines | 48% |
| Likes for each reply | | 52% |
| Learn only from invented pairs of a farming post and a plain one on the same subject | | 53% to 68% |
| Learn only from 1,500 judged posts | | 66% to 69% |
| Judged posts and invented pairs together | 86% | 87% |
| The same, with a small language model as teacher for 40,000 unjudged posts | 90% | |
| The same, with 1,440 more judged posts. Shipped in 0.3.0 | 91% | 86% |
| The teacher itself, too big to run on every post | 92% | |

The feed column rests on 13 slop posts, so differences of several points there mean nothing. The
middle column uses the same 900 posts from "judged posts and invented pairs" down.

What came out of it:

- **Neither real posts nor invented pairs were enough alone.** Pairs teach how farming is built, and real posts teach what an
  ordinary feed looks like.
- **A big model can teach a tiny one.** [e5-small](https://huggingface.co/intfloat/e5-small-v2) scored 40,000 posts, and a
  table of 65,536 small numbers learned to give nearly the same answers. That table is 64 KB.

The unjudged posts come from Exorde's public collection of December 2024, on Hugging Face under the MIT license.

## A bigger model

Version 0.3.0 did much worse on posts from 2026 than on those from 2024, so the training started over with newer posts. The
question was which model is best, and whether a large language model should do the judging. This is the share of slop caught
when 5% of the fine posts are marked, on two sets of 1,200 posts from 2026 that nothing learned from:

| Model | First set | Second set |
|---|---|---|
| Qwen4-35B with 28 examples, no training | 80% | 79% |
| ModernBERT-large, trained | 80% | 78% |
| Qwen3-4B, trained | 88% | 85% |
| **Qwen3-8B, trained. The teacher** | **92%** | **90%** |
| Small enough for a browser, learned from the teacher: | | |
| 6 layers, starting from MiniLM | 71% | 77% |
| 12 layers, starting from e5-small | 80% | 79% |
| **12 layers, starting from BGE-small. This is what ships** | **81%** | **81%** |
| The same, after first learning to fill in hidden words in 3.3 million X posts | 78% | 82% |

These are the models alone, with the cut-off set on each test itself so they can be compared. The
[measurements](MEASUREMENTS.md) use fixed cut-offs and the whole extension, so they come out a little lower.

- **A language model is the best judge, but too big to ship.** The 8B model needs several gigabytes. A model 300 times
  smaller learned most of what it knows.
- **Training beats asking.** The untrained 35B model did worse than an 8B model trained on judged posts.
- **Starting from a pretrained model matters most at the small end.** Small models trained from nothing caught 51 to 65%.
- **The browser size levels off near 80%.** Starting from BGE-small, from e5-small or from a model that had first read
  millions of X posts gave the same result within the noise. Averaging two of them gained 2 points on the tuning set and
  would double the download.
- **Posts near the line teach most.** 3,600 of the judged posts were picked because a model was unsure about them.

The posts come from public collections on Hugging Face: `SinclairSchneider/tweets_sample_2026`, `Rabrg/community-archive`,
`gsjcm/x_dataset_28` and `bdkzk/x_dataset_204`. The last two are MIT. The first two state no license. No post from any of
them is in this repo, only the trained numbers.

## Blood, Rattle and Boat

**Blood: yes, for the scoring engine.** It compiles to WebAssembly. It can't replace all the JavaScript, because browsers
only give extensions JavaScript access to the page, so a thin layer stays in TypeScript. Blood is pre-alpha and
breaks compatibility between versions, so the version stays pinned.

I first tested this in a Boat sandbox with a six-phrase scorer:

| Browser | Page policy | Scoring in the page script | Scoring in the background script |
|---|---|---|---|
| Chromium 161 | X's real policy | Works | Works |
| Chromium 161 | Blocks every script | Works | Works |
| Firefox 162 | X's real policy | Works | Works |
| Firefox 162 | Blocks every script | Works | Works |

The test page copied X's security policy. It wasn't X itself. The full engine is 64 KB and runs in the page script. Its
results are in [the measurements](MEASUREMENTS.md).

**Rattle: not in the product.** [Rattle](https://github.com/anthropics/rattle) only builds x86-64 Linux programs, so it
can't produce anything a browser runs. Its authors call it an unmaintained research preview that shouldn't be
deployed. It could later prove a small reference version of the scoring arithmetic, to test the Blood engine against.
That proof wouldn't cover the WebAssembly people run, so Dross couldn't be called "formally verified".

**Boat: yes.** It runs builds and browser tests. It has no Safari, which needs a Mac.
