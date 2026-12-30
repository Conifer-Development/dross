<a href="https://dross.conifer.build"><img src="assets/readme/banner.png" alt="Dross by Conifer. No Slop in your X feed."></a>

<p align="center">
  <a href="https://github.com/Conifer-Development/dross/actions/workflows/check.yml"><img src="https://github.com/Conifer-Development/dross/actions/workflows/check.yml/badge.svg?branch=main" alt="Checks"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3bbbee?labelColor=101214" alt="MIT license"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/browsers-Chrome_%C2%B7_Firefox-3bbbee?labelColor=101214" alt="Browsers: Chrome and Firefox"></a>
  <a href="https://huggingface.co/charlesv11/dross-judge"><img src="https://img.shields.io/badge/models-Hugging_Face-3bbbee?labelColor=101214" alt="Models on Hugging Face"></a>
</p>

<p align="center">
  <a href="https://dross.conifer.build"><b>Website</b></a> &nbsp;·&nbsp;
  <a href="#installation">Installation</a> &nbsp;·&nbsp;
  <a href="#results">Results</a> &nbsp;·&nbsp;
  <a href="#privacy">Privacy</a> &nbsp;·&nbsp;
  <a href="#development">Development</a> &nbsp;·&nbsp;
  <a href="#documentation">Documentation</a>
</p>

# Dross

Dross is an open source browser extension by [Conifer](https://www.conifer.build) that removes slop, spam and engagement farming from the X
feed. A language model reads each post in the browser, so posts stay on the device by default. Every decision comes with a reason and can be
undone.

| On 4,226 posts it had never seen | On the device | With an optional second look |
|---|---|---|
| Slop removed | 57% | 75% |
| Good posts removed by mistake | 2.1% | 0.8% |

Half of these posts are under 208 characters. AI readers judged them, not people. See [Results](#results).

## Installation

### Chrome

1. [Download Dross](https://dross.conifer.build) and leave the file zipped.
2. Open `chrome://extensions`, switch on Developer mode and leave it on.
3. Drop the file on that page.

Dross starts at once, also in X tabs that are already open. To update, drop a newer file on the same page. Your settings stay. The same
steps should work in other browsers built on Chrome, such as Edge and Brave, but we haven't tested those.

### Firefox

1. [Download Dross](https://dross.conifer.build) and leave the file zipped.
2. Open `about:debugging#/runtime/this-firefox`.
3. Choose "Load Temporary Add-on" and pick the file.

Firefox removes Dross when it closes, because Mozilla hasn't signed it yet.

> [!NOTE]
> Dross isn't in the Chrome or Firefox store yet, so it doesn't update by itself. It reads English only for now. The download is 25 MB.

## Features

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/popup-dark.png">
    <img src="assets/readme/popup-light.png" width="380" alt="The Dross popup: 3 of 9 posts read like slop, with each post, the reason, and buttons to show it or mark it as not slop.">
  </picture>
</p>

Three settings decide what happens to slop:

| | Clear cases | Less certain ones |
|---|---|---|
| **Remove**, the default | Leave the page | Fold into one line with a "Show" button |
| **Fold** | Fold into one line | Get a label |
| **Label** | Get a label | Get a label |

- **Reasons.** Each note says why a post was marked, such as "Hook opener" or "Engagement bait". Dross judges how a post reads, not whether
  AI wrote it.
- **Undo.** "Not slop" brings a post back. "Allow" leaves its author alone for good.
- **Personal taste.** Mark posts yourself with the button under each one. Once several marks have something in common, Dross judges similar
  posts your way.
- **Scope.** It runs in For You, replies and search. Following and profiles are optional.
- **No actions on your account.** Dross only changes what you see. It never blocks, mutes, reports or likes anything on X.

## How it works

1. **A small language model** reads the whole post in the browser and makes the decision. It learned from real posts what slop looks like.
2. **Signals** look for patterns with a name, such as stock phrases, engagement bait, follow trading, giveaways and copied posts. They explain
   the decision. Only bait and copies can add to it.
3. **A second look** is optional and off by default. Two large models judge the posts the small one is unsure about, roughly 1 in 5. They run
   on a server you choose, and you can [host your own](judge/README.md). Conifer runs a small trial server by invitation only.

[The compass](docs/COMPASS.md) defines what counts as slop.

## Results

Dross was tested once on 4,226 public English posts from 2026 that its models had never seen. Half are under 208 characters. "Marked" means
labelled, folded or removed, and "fine" means not slop. AI readers judged the posts, not people, and real feeds are harder.
[The measurements](docs/MEASUREMENTS.md) describe the method and its limits.

### Effect of a second look

A second look removes more slop and makes fewer mistakes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/second-look-dark.png">
  <img src="assets/readme/second-look-light.png" alt="On your device, then with a second look. Slop marked: 83%, 85%. Slop removed: 57%, 75%. Fine posts marked: 6.4%, 1.9%. Fine posts removed: 2.1%, 0.8%.">
</picture>

### Slop found at each error rate

Each model alone, on every post. When 2% of fine posts are marked by mistake, the large models find 89% of the slop and the model on the
device 56%.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/mistakes-dark.png">
  <img src="assets/readme/mistakes-light.png" alt="Slop found when 0.5, 1, 2, 3, 5 and 10% of fine posts are marked. Model on your device: 27, 35, 56, 65, 79 and 88%. Two large models: 71, 83, 89, 92, 96 and 99%.">
</picture>

### Long posts, cut and whole

X cuts long posts at "Show more", and Dross reads them to the end. This is a separate set of 264 long slop posts and 344 long fine ones. They
were picked for being hard to judge, so only the difference between the bars is meaningful.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/long-posts-dark.png">
  <img src="assets/readme/long-posts-light.png" alt="Cut, then whole. On your device: slop marked 80%, 94%; slop removed 46%, 74%; fine posts marked 49%, 61%. Large models: slop marked 81%, 98%; slop removed 64%, 83%; fine posts marked 26%, 26%; fine posts removed 14%, 8%.">
</picture>

## Privacy

Dross reads posts on your device. It has no accounts, ads or analytics. Two optional features send posts, and both are off by default:

- **Sending your marks** helps train Dross. It sends the text and link of each post you mark, and your verdict. Turning it off deletes what
  you sent.
- **A second look** sends the text of unsure public posts, any public quote, a picture count and up to five earlier public posts by the
  same author to the server you chose. It never sends names or handles for this.

Direct messages and posts from locked accounts are never sent. [PRIVACY.md](PRIVACY.md) has the details.

## Development

Building needs Linux, Node 24, clang, wasm-ld (package `lld`) and [Blood](https://blood-lang.org) 0.0.23.

```sh
npm ci
npm run engine   # tests the scoring engine and builds it to WebAssembly
npm run build    # writes dist/chrome and dist/firefox
```

Then open `chrome://extensions`, choose "Load unpacked" and pick `dist/chrome`. In Firefox, load `dist/firefox/manifest.json` as a temporary
add-on.

<details>
<summary><b>Linux installer</b></summary>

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
<summary><b>Tests</b></summary>

```sh
npx playwright install chromium
FIREFOX=/path/to/firefox npm test
```

`npm run test:install` checks the Linux installer. It changes system folders, so run it in a sandbox.

</details>

<details>
<summary><b>Models and training</b></summary>

[tools/train](tools/train/README.md) makes the model in the extension, using rented GPUs. The judged posts aren't in this repo, because they
belong to their authors. The two large models are on Hugging Face as
[charlesv11/dross-judge](https://huggingface.co/charlesv11/dross-judge), and [judge](judge/README.md) is the server that runs them.
[server](server/README.md) receives the marks people send.

</details>

## Documentation

- [Compass](docs/COMPASS.md): what counts as slop
- [Research](docs/RESEARCH.md): what exists, how X's own algorithm treats slop, and what detection can and can't do
- [Plan](docs/PLAN.md): how Dross works and what comes next
- [Measurements](docs/MEASUREMENTS.md): what has been measured, and what hasn't
- [Changes](CHANGELOG.md): what is new in each version
- [Security](SECURITY.md): what Dross promises, and how to report a problem privately

## Contributing and support

Report bugs and wrong verdicts in the [issues](https://github.com/Conifer-Development/dross/issues), and security problems
[privately](SECURITY.md). Every change has to pass the [checks](.github/workflows/check.yml). Please don't add posts from X without their
authors' consent.

## License

Dross is released under the [MIT license](LICENSE). Some phrase lists come from FeedHive and the small model starts from BGE-small, see
[NOTICE](NOTICE). The Conifer name and mark belong to Conifer.

<br>

<p align="center">
  <a href="https://www.conifer.build"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/mark.svg"><img src="assets/readme/mark-light.svg" width="44" alt="Conifer"></picture></a><br>
  Made by <a href="https://www.conifer.build">Conifer</a> &nbsp;·&nbsp; <a href="https://x.com/coniferbuild">X</a> &nbsp;·&nbsp; <a href="https://huggingface.co/charlesv11/dross-judge">Hugging Face</a>
</p>
