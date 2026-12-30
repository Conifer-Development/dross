<a href="https://dross.conifer.build"><img src="assets/readme/banner.png" alt="Dross by Conifer. No Slop in your X feed."></a>

<p align="center">
  <a href="https://dross.conifer.build"><b>Download</b></a> &nbsp;·&nbsp;
  <a href="#results">Results</a> &nbsp;·&nbsp;
  <a href="#privacy">Privacy</a> &nbsp;·&nbsp;
  <a href="#build-it-yourself">Build</a> &nbsp;·&nbsp;
  <a href="https://huggingface.co/charlesv11/dross-judge">Models</a> &nbsp;·&nbsp;
  <a href="https://www.conifer.build">Conifer</a>
</p>

<p align="center">
  <a href="https://github.com/Conifer-Development/dross/actions/workflows/check.yml"><img src="https://github.com/Conifer-Development/dross/actions/workflows/check.yml/badge.svg?branch=main" alt="Checks"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3bbbee?labelColor=101214" alt="MIT license"></a>
  <a href="https://dross.conifer.build"><img src="https://img.shields.io/badge/runs_in-Chrome_%C2%B7_Firefox-3bbbee?labelColor=101214" alt="Runs in Chrome and Firefox"></a>
</p>

# Dross

Dross is a free browser extension that takes slop, spam and engagement farming out of your X feed. It reads each post on your
device, removes the ones that read like slop, and shows you what went and why.

The name is the word for the scum you skim off molten metal.

## Install

**Chrome**, and browsers built on it such as Edge and Brave, which we haven't tested:

1. [Download Dross](https://dross.conifer.build) and leave the file zipped.
2. Open `chrome://extensions`, switch on Developer mode and leave it on.
3. Drop the file on that page.

It works at once, also in X tabs that are already open. To update, download the new file and drop it on the same page. Your settings stay.

**Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on" and pick the file. Firefox removes it
when it closes, because Mozilla hasn't signed Dross yet.

Dross isn't in the Chrome or Firefox store yet. The download is 25 MB, and Dross reads English only for now.

## What it does

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/popup-dark.png">
    <img src="assets/readme/popup-light.png" width="380" alt="The Dross popup: 3 of 9 posts read like slop, with each post, the reason, and buttons to show it or mark it as not slop.">
  </picture>
</p>

You choose what happens to slop:

| | Clear cases | Less certain ones |
|---|---|---|
| **Remove**, the default | Leave the page | Fold into one line with a "Show" button |
| **Fold** | Fold into one line | Get a label |
| **Label** | Get a label | Get a label |

A label says why, such as "Reads like slop · Hook opener, Engagement bait". It never means "written by AI", because Dross can't tell that.

- **You can always undo it.** Press "Not slop" to bring a post back, or "Allow" to leave its author alone for good.
- **It learns your taste.** Press the small tilted square under a post to mark it as slop. Once several of your marks have something in
  common, Dross judges other posts of that kind your way too.
- **You pick where it runs.** For You, replies and search are on. Following and profiles are off.
- **It only changes your screen.** It never blocks, mutes, reports or likes anything on X.

## How it works

1. **A small language model** reads the whole post, in your browser. It learned from real posts what slop looks like, and it makes the
   decision.
2. **Signals** look for things that have a name: stock phrases, "comment GUIDE" bait, follow trading, giveaways, copied posts, and replies
   that only praise. They explain the decision. Only bait and copies can add to it.
3. **A second look** is optional and off. Two large models judge the posts the small one is unsure about, about 1 in 5. They run on a
   server you choose, and [you can run your own](judge/README.md). Conifer runs a small trial server by invitation only.

[The compass](docs/COMPASS.md) says what counts as slop.

## Results

We tested Dross once on 4,226 public English posts from 2026 that its models had never seen. Half are under 208 characters. "Marked"
means labelled, folded or removed. AI readers judged which posts are slop, not people, and real feeds are harder.

### What a second look adds

On your device alone, Dross removes 57% of the slop and 2.1% of the fine posts. A second look removes more slop and makes fewer mistakes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/second-look-dark.png">
  <img src="assets/readme/second-look-light.png" alt="On your device, then with a second look. Slop marked: 83%, 85%. Slop removed: 57%, 75%. Fine posts marked: 6.4%, 1.9%. Fine posts removed: 2.1%, 0.8%.">
</picture>

### How much slop it finds for the mistakes you allow

Each model alone on every post. If 2% of fine posts may be marked, the large models find 89% of the slop and the one on your device 56%.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/mistakes-dark.png">
  <img src="assets/readme/mistakes-light.png" alt="Slop found when 0.5, 1, 2, 3, 5 and 10% of fine posts are marked. Model on your device: 27, 35, 56, 65, 79 and 88%. Two large models: 71, 83, 89, 92, 96 and 99%.">
</picture>

### Long posts: read to the end or cut at "Show more"

X cuts long posts, and Dross reads them to the end. This is a separate set of 264 long slop posts and 344 long fine ones. We picked them
for being hard, so only the difference between the bars means something.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/long-posts-dark.png">
  <img src="assets/readme/long-posts-light.png" alt="Cut, then whole. On your device: slop marked 80%, 94%; slop removed 46%, 74%; fine posts marked 49%, 61%. Large models: slop marked 81%, 98%; slop removed 64%, 83%; fine posts marked 26%, 26%; fine posts removed 14%, 8%.">
</picture>

[The measurements](docs/MEASUREMENTS.md) say how we counted, and what this does and doesn't show.

## Privacy

Dross reads posts on your device. It has no account, ads or analytics. Two things can send posts, and both stay off until you turn them on:

- **Sending your marks** to help train Dross. It sends the text and link of each post you mark, and your verdict. Turning it off deletes
  what you sent.
- **A second look.** It sends the text of unsure public posts, any public quote, a picture count and up to five earlier public posts by the
  same author to the server you chose. It never sends names or handles for this.

Direct messages and posts from locked accounts are never sent. [PRIVACY.md](PRIVACY.md) has the details.

## Build it yourself

You need Linux, Node 24, clang, wasm-ld (package `lld`) and [Blood](https://blood-lang.org) 0.0.23.

```sh
npm ci
npm run engine   # tests the scoring engine and builds it to WebAssembly
npm run build    # writes dist/chrome and dist/firefox
```

Then open `chrome://extensions`, choose "Load unpacked" and pick `dist/chrome`. In Firefox, load `dist/firefox/manifest.json` as a temporary
add-on.

<details>
<summary><b>Install it on Linux with a script</b></summary>

For Google Chrome and Chromium:

```sh
npm run pack
dist/linux/install.sh            # asks for your password, then restart the browser
dist/linux/install.sh --remove   # takes it out again
```

A copy you build is signed with your own key, which `npm run pack` makes in `~/.config/dross` the first time, so you update it by building
again. Copies from this repository's releases will update by themselves, once there are any. If you remove Dross inside the browser instead,
the browser remembers and won't take it back from this script.

If X runs in its own app window without a toolbar, click the diamond on any Dross note to open the settings.

</details>

<details>
<summary><b>Test it</b></summary>

```sh
npx playwright install chromium
FIREFOX=/path/to/firefox npm test
```

`npm run test:install` checks the Linux installer. It changes system folders, so run it in a sandbox.

</details>

<details>
<summary><b>Train the models</b></summary>

[tools/train](tools/train/README.md) makes the model in the extension, using rented GPUs. The judged posts aren't in this repo, because they
belong to their authors. The two large models are on Hugging Face as
[charlesv11/dross-judge](https://huggingface.co/charlesv11/dross-judge), and [judge](judge/README.md) is the server that runs them.
[server](server/README.md) receives the marks people send.

</details>

## Read more

- [Compass](docs/COMPASS.md): what counts as slop
- [Research](docs/RESEARCH.md): what exists, how X's own algorithm treats slop, and what detection can and can't do
- [Plan](docs/PLAN.md): how Dross works and what comes next
- [Measurements](docs/MEASUREMENTS.md): what has been measured, and what hasn't
- [Changes](CHANGELOG.md): what is new in each version
- [Security](SECURITY.md): what Dross promises, and how to report a problem privately

## License

The code is under the [MIT license](LICENSE). Some phrase lists come from FeedHive and the small model starts from BGE-small, see
[NOTICE](NOTICE). The Conifer name and mark belong to Conifer.

<br>

<p align="center">
  <a href="https://www.conifer.build"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/mark.svg"><img src="assets/readme/mark-light.svg" width="44" alt="Conifer"></picture></a><br>
  Made by <a href="https://www.conifer.build">Conifer</a> &nbsp;·&nbsp; <a href="https://x.com/coniferbuild">X</a> &nbsp;·&nbsp; <a href="https://huggingface.co/charlesv11/dross-judge">Hugging Face</a>
</p>
