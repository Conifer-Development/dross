# Plan

Based on [the research](RESEARCH.md).

## How it works

```
X page -> page.ts reads the post -> scoring engine (Blood, WebAssembly) -> label, fold or leave alone
                                        ^
                     memory.ts: copies and repeat authors seen in this tab
```

- **`extension/src/page.ts`** holds all knowledge of X's page, because that is what breaks.
- **`engine/`** takes a post and returns a score with its signals. It knows nothing about browsers, so scripts can run it
  on large sets of posts.
- **`extension/src/content.ts`** decides what to do with the score.

## Decisions

- **Label or Filter is a setting.** Label is the default until wrong marks are measured on recent posts.
- **Two signals before a post is folded.** One stock phrase, one hook or one chatbot leftover only earns a label.
- **Three copies make a copied post.** X's own spam rules also ignore a single match.
- **When something can't be read, the post stays.**
- **Never folded:** your own posts, accounts you allowed, the post you opened, and other posts by its author on that page.
- **Memory ends with the tab.** Dross keeps no record of what you read.

## Where it works

| | Now | Later |
|---|---|---|
| Browsers | Chrome, Edge, Brave and other Chromium browsers, Firefox | Firefox for Android, then Safari on Mac and iPhone |
| Parts of X | For You, replies, search. Following, profiles and lists are optional | Quoted posts, notifications |

An extension can't change X's own phone apps.

## Next

1. **Use it on X** and fix what differs from the test page.
2. **Test set.** Collect recent posts with consent, with at least two people judging each. Publish how much slop Dross
   catches next to how many good posts it marks.
3. **Tune** the phrases and points on half of that set, and report on the other half.
4. **Release.** Make the repo public and submit to the Chrome and Firefox stores.
5. **Maybe a small local model,** if it beats the rules on that test set.
