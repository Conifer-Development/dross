# Plan

A proposal based on [the research](RESEARCH.md).

## How it works

```
X page -> page adapter (TypeScript) -> scoring engine (Blood, WebAssembly) -> hide, collapse or leave
                                              ^
                                    settings and corrections, stored on the device
```

- **Page adapter.** Finds posts as they load and reads the text, author, labels and links. All knowledge of X's page
  structure lives here, because that is what breaks.
- **Scoring engine.** Takes a post and returns a score with reasons. It knows nothing about browsers, so it can also run
  as a command-line tool and be tested on large sets of posts.
- **Action.** Strong matches are hidden. Borderline ones collapse to one line with the reason and a "Show" button.

## Signals

No single signal hides a post.

1. **Writing:** stock phrases, hook formulas, one-line-per-sentence posts, engagement bait, hashtag walls.
2. **Spam:** near-identical replies in a thread, link and crypto bait, replies that only restate the post.
3. **Account:** how often this author's posts were flagged on this device. Several posts say more than one.
4. **Labels:** X's own AI and ad labels.
5. **You:** "Not slop" and "Hide this" adjust the weights. People you follow are never hidden unless you choose it.

A small local model can come later, if it beats the rules on real posts.

## Where it works

| | First version | Later |
|---|---|---|
| Browsers | Chrome, Edge, Brave and other Chromium browsers, Firefox | Firefox for Android, then Safari on Mac and iPhone |
| Parts of X | For You, Following, replies, search | Lists, profiles, notifications, quoted posts |

An extension can't change X's own phone apps.

## Order of work

1. **Test set.** Collect posts with consent and have at least two people label each. Without this no accuracy claim is
   possible.
2. **Engine.** Writing and spam signals in Blood, measured on the test set.
3. **Extension.** Chromium and Firefox, on the four main parts of X, in label-only mode first.
4. **Automatic hiding.** Turn it on by default once fewer than 1 in 100 good posts are wrongly hidden. This target is a
   starting proposal.
5. **Release.** Make the repo public and submit to the Chrome and Firefox stores.
