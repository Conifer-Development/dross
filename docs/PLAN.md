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
- **`extension/src/judge.ts`** is left out of the Dross people install since 0.8.1. It groups up to 16 unsure public posts for a second look on a server the person chose. It waits up
  to 150 ms to fill a group. After four seconds or a bad answer, the local decision stands. A post already on screen can get
  a label but can't disappear when the answer arrives.
- **`extension/src/model.ts`** decides from the model's score and the signals together.
- **`extension/src/content.ts`** acts on the decision. It asks about one post at a time, so one busy tab doesn't hold up another.
- **`extension/src/marks.ts`** runs in the background page. It saves settings and marks one by one, so two tabs can't undo each
  other's. It also learns from the marks (`taste.ts`) and sends them, if the person agreed, to **`server/`**.

## Decisions

- **Opinionated by default.** Clear cases leave the page and uncertain ones fold. Fold, Label and Off are settings.
- **[The compass](COMPASS.md) says what slop is.** Slop asks for something and gives little. How a post looks is not evidence.
- **The model decides, and the signals say why.** Only two kinds of signal can add to it: what the page shows, such as copies, and
  what a post asks for, such as "comment GUIDE" or follow trading. Lists, emoji and hype words mark nothing by themselves.
- **When in doubt, the post stays.** A good post lost costs more than a weak one seen.
- **A large language model teaches, a small one ships.** An 8-billion-weight model scored 430,000 posts, and a model small
  enough for the browser learned from it. It adds 28 MB and about 15 to 110 ms a post in the background, on the device.
- **Everything removed is listed** in the popup with its reasons and a "Show" button.
- **A busy post isn't a farm.** Many replies only count when the likes are under twice as many, and never alone.
- **Three copies make a copied post.** X's own spam rules also ignore a single match.
- **When something can't be read, the post stays.** When Dross itself breaks, it leaves the page and everything comes back.
- **Never hidden:** your own posts (not yet on X's newer site), accounts you allowed, the post you opened, and other posts by its
  author on that page.
- **Your word is final.** A post you mark follows it whatever the model says, and so do its copies.
- **Learning has to prove itself.** Marks only change how other posts are judged if they would have predicted each other. What they
  teach can fold a post, but never removes one alone.
- **Sending marks needs a yes.** It is off until then, and turning it off deletes them.
- **No second look for now.** Everything runs on the device. If it returns, it needs its own yes. There is no default server. The tab can include up to five earlier public posts by
  the author. The background page remembers only hashes and scores after it gets an answer.
- **One strictness.** Balanced, for everyone. Marks do the rest.
- **Post text stays in memory only until the tab closes,** apart from the posts you mark.
- **Leaving puts the page back.** When Dross is removed or updated, open X tabs return to normal within seconds, without a reload.

## Where it works

| | Now | Later |
|---|---|---|
| Browsers | Chrome, Edge, Brave and other Chromium browsers, Firefox | Firefox for Android, then Safari on Mac and iPhone |
| Parts of X | For You, replies, search. Following, profiles and lists are optional | Quoted posts, notifications |

An extension can't change X's own phone apps.

## Next

1. **Use 0.6.0 on X** for a week and fix what differs from the test page. Check the newer site as soon as an account gets it:
   who you are, the For You and Following tabs, and what stays when a post goes.
2. **Make the repo public and release,** which starts automatic updates. See [Releasing](RELEASING.md).
3. **Start the server** that receives marks: see [server](../server/README.md). Until then marks wait on the device.
4. **Train and test on people's own judgments.** The model learned from AI readers. Keep some people's marks out of training, and
   publish the results on those.
5. **Stores.** Submit to the Chrome and Firefox stores. That brings one-click installs and automatic updates to Windows, Mac
   and Firefox.

Ideas not built: one account flooding the feed, reposted clips, slop inside quoted posts, and X's
own ads.
