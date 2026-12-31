# Design and roadmap

See [Research](RESEARCH.md) for the evidence behind these decisions.

## How it works

```
X page -> page.ts reads the post -> scoring engine (Blood, WebAssembly) -> signals -+-> remove, fold, label
              |                                                                     |   or leave alone (model.ts)
              +-> background page: the learned model, same engine -> one score ----+
              +-> memory.ts: copies and repeat authors seen in this tab
```

- `extension/src/page.ts` isolates the markup differences between the older and newer X sites.
- `engine/` scores posts, returns signals and runs the learned model. The engine has no browser dependencies,
  so measurement scripts can run it on large datasets.
- `extension/src/background.ts` shares one model across tabs. `pieces.ts` tokenizes the text and `network.ts`
  runs inference. If inference fails, Dross uses the signals alone.
- `extension/src/model.ts` combines the model score and signals. `content.ts` applies the verdict and limits each
  tab to one request at a time so a busy tab cannot delay the others.
- `extension/src/marks.ts` serializes settings and mark changes across tabs. It delegates local learning to
  `taste.ts` and sends marks to `server/` only with consent.

## Filtering rules

- The [classification criteria](COMPASS.md) focus on what a post offers and what it asks of readers.
  Formatting alone is insufficient. Lists, emoji and hype words can explain a verdict.
  Only page evidence such as copies and direct requests such as "comment GUIDE" or follow trading can strengthen it.
- The default mode removes clear cases and folds less certain ones. Fold, Label and Off are also available.
  Balanced is the only strictness setting. The popup lists removed posts with reasons and a "Show" button.
- The model learned from 430,000 posts scored by an 8-billion-parameter model. It adds 28 MB and takes about
  15 to 110 ms per post in the background.
- Reply volume counts only when likes are fewer than twice the replies. It cannot decide a verdict alone.
  Copy detection requires three copies. X's spam rules also ignore a single match.
- Leave unreadable posts visible. Exclude allowed accounts, the opened post and other posts by its author on that
  page. Exclude the signed-in user's posts where identifiable. The newer site still lacks this check.
- Manual marks override the model for a post and its copies. They affect similar posts only if they predict
  held-out marks. Personalization alone can fold a post at most.
- Sharing marks is off by default. Turning it off deletes submitted marks. Unmarked text stays in memory
  only until the tab closes.
- On failure, restore the page. On update or removal, open X tabs should recover within seconds without reloading.

## Disabled server review

Since 0.8.1, standard builds exclude `extension/src/judge.ts`. The experimental build requires separate consent
and has no default server. A batch holds up to 16 uncertain public posts and waits up to 150 ms to fill.
Each post can include up to five earlier public posts by the same author from this tab. After four seconds or
an invalid response, the local verdict stands. A late response can label a visible post but cannot hide it.
The background page retains only hashes and scores after a response.

## Where it works

| | Now | Later |
|---|---|---|
| Browsers | Chrome and Firefox. Edge, Brave and other Chromium browsers are untested | Firefox for Android, then Safari on Mac and iPhone |
| Parts of X | For You, replies, search. Following, profiles and lists are optional | Quoted posts, notifications |

An extension can't change X's own phone apps.

## Next

1. Verify account detection, For You and Following tabs, and removal behavior on the newer signed-in site.
   Compare a week of use on X with the fixtures to cover the signed-in testing gap from 0.6.0.
2. [Release](RELEASING.md) the Linux installer with automatic updates.
3. Deploy the [marks service](../server/README.md). Until then, submitted marks wait on the device.
4. Train and evaluate the model on human judgments. Training used AI readers. Reserve some contributors' marks
   for evaluation only and publish the results.
5. Submit to the Chrome and Firefox stores for installation and updates on Windows, Mac and Firefox.

Dross does not yet handle flooding by one account, reposted clips, slop inside quoted posts or X's own ads.
