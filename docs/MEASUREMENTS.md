# Measurements

Version 0.1.0, 26 December 2026.

## Good posts wrongly marked

16,489 English tweets from the public [TweetEval](https://github.com/cardiffnlp/tweeteval) sets (sentiment, irony and
emotion). They were written years before chatbots, so almost none should be marked.

| Strictness | Labelled | Folded in Filter mode |
|---|---|---|
| Relaxed | 5 (0.03%) | 0 |
| Balanced, the default | 19 (0.12%) | 0 |
| Strict | 945 (5.73%) | 6 (0.04%) |

Most of Strict's labels come from hashtags: 682 of these tweets have a wall of them, a habit of that time.

What this doesn't show:

- **How much slop Dross catches.** That needs recent posts labelled by hand. Nobody has done this yet.
- **How it does on today's posts.** These tweets are short and old, and long posts give phrases more chances to match.
- **Copied replies and repeat authors.** The tweets come without threads or authors, so those signals never fired.

Repeat it with `node tools/measure.mjs posts.txt`, one post per line.

## Copied posts

Dross calls two posts copies when their 64-bit fingerprints differ in at most 8 bits. Among about 131 million pairs of
those tweets, roughly 40 were that close. Most of the pairs sampled were real copies. One pair at 9 bits and one at 10
were not, which is why the limit is 8.

Changing one word moves a fingerprint by 7 bits at the median, so a spammer who rewrites a few words gets through.
Repeat it with `node tools/copies.mjs posts.txt`.

## Browsers

`npm test` passes in Chromium 161 and Firefox 162 on a page built with the parts of X's markup that Dross reads, under a
stricter security policy than X's. With 300 posts on the page, frames took about 17 ms in both, the normal pace of a
60 Hz screen.

Not tested: X itself, Safari, Firefox for Android.
