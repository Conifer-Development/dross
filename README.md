<img src="assets/icon.svg" width="64" height="64" alt="">

# Dross

Dross is the scum you skim off molten metal. This browser extension skims it off X.

It scores each post on your device. Posts that read like slop, spam or engagement farming leave your feed, and the popup
lists what went and why. Nothing you read is sent anywhere.

- **Remove** (the default) takes clear cases off the page. Less certain ones fold into one line with a "Show" button.
- **Fold** folds the clear cases and labels the rest.
- **Label** hides nothing. It adds a line such as "Reads like slop · Hook opener, Engagement bait".

It judges in two ways:

- **A small language model** has learned from real posts what slop looks like as a whole. It runs on your device, once per
  browser. It shows up as "Overall pattern".
- **Signals** look for things that can be named: stock phrases and templates, "drop your link" and "comment GUIDE" bait,
  question and greeting posts that collect far more replies than usual, follow trading, giveaways and sales pushes, "this
  changes everything" hype, copied posts, and replies that only praise or repeat the post.

A post is only removed when the model is sure or the evidence agrees. "Allow" always leaves that account alone. The popup
sets how strict Dross is and where it runs: For You, replies and search are on, Following and profiles are off.

**How well it works:** on two sets of 1,200 real posts from 2026 that it hadn't learned from, Dross marked 77% and 81% of the
slop, and 4 to 5% of the fine posts. It removed 54% and 56% of the slop, and about 1% of the fine posts. AI readers judged
those posts, and half are under about 220 characters. Fine posts about technology get marked more often, about 8%. See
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

## Help measure it

Open the popup, then "Help measure Dross", and turn on the buttons. Each post gets "Slop" and "Fine". Your choices stay
in the browser. Exporting makes a copy, and "Delete all" removes them.

## Train the model

[tools/train](tools/train/README.md) makes `extension/model.bin`, using rented GPUs. The judged posts aren't in this repo,
because they belong to their authors. [tools/hub](tools/hub/README.md) is the model's Hugging Face page, for using it outside the
browser.

## Read more

- [Research](docs/RESEARCH.md): what exists, how X's own algorithm treats slop, and what detection can and can't do
- [Plan](docs/PLAN.md): how Dross works and what comes next
- [Measurements](docs/MEASUREMENTS.md): what has been measured, and what hasn't
- [Releasing](docs/RELEASING.md), [changes](CHANGELOG.md) and [security](SECURITY.md)

## License

MIT. Some phrase lists come from FeedHive and the model starts from BGE-small, see [NOTICE](NOTICE).
