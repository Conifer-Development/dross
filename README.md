<img src="assets/icon.svg" width="64" height="64" alt="">

# Dross

Dross is the scum you skim off molten metal. This browser extension skims it off X.

It scores each post on your device. Posts that read like slop, spam or engagement farming leave your feed, and the popup
lists what went and why. Nothing leaves your device unless you turn on sending marks or asking for a second look.

- **Remove** (the default) takes clear cases off the page. Less certain ones fold into one line with a "Show" button.
- **Fold** folds the clear cases and labels the rest.
- **Label** hides nothing. It adds a line such as "Reads like slop · Hook opener, Engagement bait".

On your device it judges in two ways:

- **A small language model** has learned from real posts what slop looks like as a whole. It runs on your device, once per
  browser. It shows up as "Overall pattern".
- **Signals** look for things that can be named: stock phrases and templates, "drop your link" and "comment GUIDE" bait,
  question and greeting posts that collect far more replies than usual, follow trading, giveaways and sales pushes, "this
  changes everything" hype, copied posts, and replies that only praise or repeat the post.

The model decides. Signals explain its choice, and only bait and copies can add to it. Lists, emoji and hype words mark nothing by
themselves. [The compass](docs/COMPASS.md) says what counts as slop. "Allow" always leaves that account alone. The popup
sets where it runs: For You, replies and search are on, Following and profiles are off.

## Make it yours

Under every post there is a small tilted square. Press it to mark the post as slop. On a post Dross got wrong, choose "Not slop".

- **That post** follows your word at once, and so do copies of it.
- **Its author's other posts** lean a little your way.
- **Posts of the same kind** follow once several marks have something in common. Dross checks itself first: it leaves out some of
  your marks and only uses what it learned if that would have predicted them.

You can undo each mark, or forget all of them, in the popup. All of this happens on your device.

**Marks can train Dross for everyone.** After your first mark, Dross asks whether to send yours. If you say yes, it sends the
text and link of each post you mark, and your verdict. Turning it off deletes what you sent. See [PRIVACY.md](PRIVACY.md).

**A second look is optional.** If you run a Dross judge, enter its address in the popup and turn on "Ask a second time about
unsure posts". Conifer runs a small trial server by invitation only. Your server gets unsure public posts, any public quote Dross can verify, a picture
count and up to five earlier public posts by the author from this tab. If it doesn't answer, the local decision stands.
On 4,226 unseen posts a second look cut fine posts marked from 6.4% to 1.9%, and removed 75% of the slop instead of 57%. The server is in
[judge](judge/README.md).

**How well it works:** on 823 posts from 2026 that it had never seen, half under 245 characters, the default setting marked 86% of the
slop and 7% of the good posts. It removed 57% and 2%. AI readers judged those posts, not people, and real feeds are harder. See
[the measurements](docs/MEASUREMENTS.md) for what that does and doesn't show. English only for now.

The model makes the download about 28 MB.

## Build it

You need Linux, Node 24, clang, wasm-ld (package `lld`) and [Blood](https://blood-lang.org) 0.0.23.

```sh
npm ci
npm run engine   # tests the scoring engine and builds it to WebAssembly
npm run build    # writes dist/chrome and dist/firefox
```

**Linux, with no clicks** in Google Chrome and Chromium:

```sh
npm run pack
dist/linux/install.sh            # asks for your password, then restart the browser
dist/linux/install.sh --remove   # takes it out again
```

Dross starts in X tabs that are already open. A copy you build is signed with your own key, which `npm run pack` makes in
`~/.config/dross` the first time, so you update it by building again. Copies from this repository's releases will update by
themselves, once there are any. If you remove Dross inside the browser instead, the browser remembers and won't take it back from
this script.

**By hand, on any system:**

- **Chrome, Edge, Brave:** open `chrome://extensions`, turn on Developer mode, choose "Load unpacked", pick `dist/chrome`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on", pick
  `dist/firefox/manifest.json`. Firefox removes it when it closes.

Chrome on Windows and Mac only installs extensions this way from its store, and Firefox needs a copy signed by Mozilla.
Dross is in neither store yet.

If X runs in its own app window without a toolbar, click the diamond on any Dross note to open the settings. They apply to
every X tab at once.

## Test it

```sh
npx playwright install chromium
FIREFOX=/path/to/firefox npm test
```

`npm run test:install` checks the Linux installer. It changes system folders, so run it in a sandbox.

## Train the model

[tools/train](tools/train/README.md) makes `extension/model.bin`, using rented GPUs. The judged posts aren't in this repo,
because they belong to their authors. [server](server/README.md) receives the marks people send. [tools/hub](tools/hub/README.md) is the model's Hugging Face page, for using it outside the
browser. The two large models behind the second look are at [charlesv11/dross-judge](https://huggingface.co/charlesv11/dross-judge).

## Read more

- [Research](docs/RESEARCH.md): what exists, how X's own algorithm treats slop, and what detection can and can't do
- [Plan](docs/PLAN.md): how Dross works and what comes next
- [Measurements](docs/MEASUREMENTS.md): what has been measured, and what hasn't
- [Releasing](docs/RELEASING.md), [changes](CHANGELOG.md), [privacy](PRIVACY.md) and [security](SECURITY.md)

## License

MIT. Some phrase lists come from FeedHive and the model starts from BGE-small, see [NOTICE](NOTICE).
