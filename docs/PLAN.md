# Plan

Based on [the research](RESEARCH.md).

## How it works

```
X page -> page.ts reads the post -> scoring engine (Blood, WebAssembly) -> signals -+-> remove, fold, label
              |                                                                     |   or leave alone (model.ts)
              +-> background page: the learned model, same engine -> one score ----+
              +-> memory.ts: copies and repeat authors seen in this tab
```

- **`extension/src/page.ts`** holds all knowledge of X's page, because that is what breaks. It reads X's older site and the
  newer one X is moving people to.
- **`engine/`** takes a post and returns a score with its signals, and runs the learned model. It knows nothing about
  browsers, so scripts can run it on large sets of posts.
- **`extension/src/background.ts`** holds the model, once for all tabs. `pieces.ts` cuts a post into the pieces it knows and
  `network.ts` runs it. If it can't run, the signals decide alone.
- **`extension/src/model.ts`** decides from the model's score and the signals together.
- **`extension/src/content.ts`** acts on the decision. It asks about one post at a time, so one busy tab doesn't hold up another.
- **`extension/src/settings.ts`** is where settings change. The background page makes the changes one by one, so two tabs can't
  undo each other's.

## Decisions

- **Opinionated by default.** Clear cases leave the page and uncertain ones fold. Fold, Label and Off are settings.
- **A post is removed when the evidence is strong or agrees.** The model is sure, or it leans that way and a signal backs it,
  or two signals agree and the model doesn't object. One signal alone only folds a post.
- **The signals say why, and the model can overrule them.** They name what they found and catch what only the page shows, such
  as copies. When the model is sure a post is fine, phrases alone don't mark it: they were wrong 9 times in 12.
- **A large language model teaches, a small one ships.** An 8-billion-weight model scored 430,000 posts, and a model small
  enough for the browser learned from it. It adds 28 MB and up to 60 ms a post in the background. Nothing leaves the device.
- **Everything removed is listed** in the popup with its reasons and a "Show" button.
- **A busy post isn't a farm.** Many replies only count when the likes are under twice as many, and never alone.
- **Three copies make a copied post.** X's own spam rules also ignore a single match.
- **When something can't be read, the post stays.** When Dross itself breaks, it leaves the page and everything comes back.
- **Never hidden:** your own posts (not yet on X's newer site), accounts you allowed, the post you opened, and other posts by its
  author on that page.
- **Memory ends with the tab.** Dross keeps no record of what you read.
- **Leaving puts the page back.** When Dross is removed or updated, open X tabs return to normal within seconds, without a reload.

## Where it works

| | Now | Later |
|---|---|---|
| Browsers | Chrome, Edge, Brave and other Chromium browsers, Firefox | Firefox for Android, then Safari on Mac and iPhone |
| Parts of X | For You, replies, search. Following, profiles and lists are optional | Quoted posts, notifications |

An extension can't change X's own phone apps.

## Next

1. **Use 0.4.0 on X** for a week and fix what differs from the test page. Check the newer site as soon as an account gets it:
   who you are, the For You and Following tabs, and what stays when a post goes.
2. **Make the repo public and release,** which starts automatic updates. See [Releasing](RELEASING.md).
3. **Test on people's own judgments.** The model learned from AI readers. Collect "Slop" and "Fine" choices with consent, then
   publish the results on posts nobody tuned on.
4. **Learn from you.** "Allow", "Show" and "Slop" could adjust the model on your device. A post you call slop today only
   becomes a saved example.
5. **Stores.** Submit to the Chrome and Firefox stores. That brings one-click installs and automatic updates to Windows, Mac
   and Firefox.

Ideas not built: one account flooding the feed, reposted clips, slop inside quoted posts, text behind "Show more", and X's
own ads.
