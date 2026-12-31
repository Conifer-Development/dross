# Changelog

## 0.8.1 (not released)

- All scoring runs on the device. This version disables server review even if previously enabled,
  removes the popup option and stops requesting access to additional sites.

## 0.8.0 (not released)

- The popup, notes and icon use Conifer's colors, typography and mark.
- Dross reads the full text X has already loaded behind "Show more". On 264 long slop posts,
  this raised the share marked from 80% to 94% and the share removed from 46% to 74%.
  On 344 long, difficult examples judged fine, false positives rose from 49% to 61%.

## 0.7.0 (not released)

- Added an optional second review for uncertain public posts on a user-configured server.
  It could include up to five earlier public posts by the same author. This required separate
  consent from mark sharing and was off by default. No hosted service was available.

## 0.6.0 (not released)

- The diamond button marks a post as slop. "Not slop" corrects a verdict. Marks apply immediately
  to the post and its copies and influence scores for other posts by the same author.
- Dross learns from consistent marks on the device. Each mark can be undone.
- Dross asks once for permission to share marks for training. It excludes unmarked posts and posts
  from locked accounts. Turning sharing off deletes submitted marks.
- The popup lists affected posts with "Show" and "Not slop" controls. An on/off switch replaces
  the Off mode. Balanced is the only strictness setting.

## 0.5.0 (not released)

- On held-out posts, Balanced reduced the share of good posts marked from 20% to 7%.
  The share of slop detected fell from 91% to 86%.
- Lists, emoji, hype words and one-line paragraphs can explain a verdict without raising the score.
- All settings flag fewer posts. Strict detects little additional slop and marks twice as many
  good posts as Balanced.
- Scoring runs about twice as fast, uses half the memory and prioritizes visible posts.

## 0.4.0 (not released)

- A new local model trained on scores from a large language model reads posts from the feed.
  Training used posts from 2026. On held-out posts, detection rose from 5 in 10 slop posts
  in 0.3.0 to about 8 in 10.
- A stock phrase alone no longer folds an otherwise fine post.
- The download is about 28 MB. The model uses about 90 MB of memory per browser.
- Added support for X's new website, which older versions could not filter.
- The popup lists every hidden post. Dross restores the page on failure or removal.
- The Linux installer checks every file before replacing an installed copy.
- Concurrent settings changes in separate tabs no longer overwrite one another.
- On technology posts, Dross still marks about 1 in 12 fine posts, usually by folding them.

## 0.3.0 (not released)

- A local model trained on real posts evaluates the full post alongside the existing signals.
  It improves detection of engagement farming and spam and adds about 65 KB.
- Linux installer releases update automatically from GitHub.
- The popup shows how many posts Dross read, even when none were marked.

## 0.2.0 (not released)

- Remove clear cases by default, fold less certain cases and list removed posts in the popup.
- Detect engagement farming through questions, greetings, reply farms, milestones, hype and sales pitches.
- Support unattended Linux installation, activation in open X tabs and cleanup on removal.

## 0.1.0 (not released)

- Label or filter posts that read like slop in For You, replies and search.
