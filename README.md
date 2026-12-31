<a href="https://dross.conifer.build"><img src="assets/readme/banner.png" alt="Dross by Conifer. No Slop in your X feed."></a>

<p align="center">
  <a href="https://github.com/Conifer-Development/dross/actions/workflows/check.yml"><img src="https://github.com/Conifer-Development/dross/actions/workflows/check.yml/badge.svg?branch=main" alt="Checks"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3bbbee?labelColor=101214" alt="MIT license"></a>
  <a href="https://huggingface.co/charlesv11/dross"><img src="https://img.shields.io/badge/models-Hugging_Face-3bbbee?labelColor=101214" alt="Models on Hugging Face"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/browsers-Chrome_%C2%B7_Firefox-3bbbee?labelColor=101214" alt="Browsers: Chrome and Firefox"></a>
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

Dross is an open source browser extension by [Conifer](https://www.conifer.build) that filters slop, spam and engagement
farming from X. A small language model scores posts in the browser. You can see why Dross hid a post and restore it.

| On 4,226 held-out posts | Marked | Removed |
|---|---|---|
| Slop | 83% | 57% |
| Good posts, by mistake | 6.4% | 2.1% |

Half of these posts are under 208 characters. AI readers judged them, not people. See [Results](#results).

## Installation

### Chrome

1. [Download Dross](https://dross.conifer.build) and leave the file zipped.
2. Open `chrome://extensions`, switch on Developer mode and leave it on.
3. Drop the file on that page.

Dross starts in open X tabs. To update, drop the new archive on the same page. Your settings carry over.
These steps should also work in Edge and Brave, though neither browser has been tested.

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

- **Reasons.** Each note explains why the post was marked, such as "Hook opener" or "Engagement bait".
  Dross evaluates how a post reads. It cannot identify who wrote it.
- **Undo.** "Not slop" restores a post. "Allow" excludes its author from filtering.
- **Personalization.** Use the button under a post to mark it. Consistent marks can change how Dross scores similar posts.
- **Scope.** It runs in For You, replies and search. Following and profiles are optional.
- **No actions on your account.** Dross only changes what you see. It never blocks, mutes, reports or likes anything on X.

## How it works

1. **A small language model** trained on real posts scores the full text in the browser.
2. **Signals** such as stock phrases, engagement bait, follow trading, giveaways and copies explain the verdict.
   Only bait and copies can strengthen it.

[The compass](docs/COMPASS.md) defines what counts as slop.

## Results

Dross was tested once on 4,226 public English posts from 2026 that its model had never seen. Half are under 208 characters. "Marked" means
labelled, folded or removed. "Fine" means the readers classified a post as acceptable. AI readers judged the posts, not people. Real feeds can be harder.
[The measurements](docs/MEASUREMENTS.md) describe the method and its limits.

### Slop found at each error rate

At a cut-off that marks 2% of fine posts by mistake, the model finds 56% of slop. At a 5% error rate, it finds 79%.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/mistakes-dark.png">
  <img src="assets/readme/mistakes-light.png" alt="Slop found when 0.5, 1, 2, 3, 5 and 10% of fine posts are marked: 27, 35, 56, 65, 79 and 88%.">
</picture>

### Long posts, cut and whole

X truncates long posts at "Show more". Dross reads the full text. This comparison uses 264 long slop posts and 344 long
fine posts selected for difficulty. Compare the paired results only. The absolute rates do not represent a typical feed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/long-posts-dark.png">
  <img src="assets/readme/long-posts-light.png" alt="Cut, then whole. Slop marked: 80%, 94%. Slop removed: 46%, 74%. Fine posts marked: 49%, 61%.">
</picture>

## Privacy

Dross reads posts on your device. It has no accounts, ads or analytics. **Sharing marks for training is off by default.**
If enabled, Dross sends the text and ID of each eligible post you mark, along with your verdict. Turning sharing off deletes submitted marks.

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
dist/linux/install.sh --remove   # uninstall
```

`npm run pack` creates a signing key in `~/.config/dross` on first use. Rebuild with the same key to update a local installation.
The Linux installer from GitHub releases supports automatic updates. If you remove Dross through the browser,
the browser remembers that choice and refuses reinstallation by script.

If X runs in its own app window without a toolbar, click the diamond on any Dross note to open the settings.

</details>

<details>
<summary><b>Tests</b></summary>

```sh
npx playwright install chromium
FIREFOX=/path/to/firefox npm test
```

The [Linux installer test](AGENTS.md#boat) changes system folders. Run it only in a sandbox.

</details>

<details>
<summary><b>Models and training</b></summary>

[Training instructions](tools/train/README.md) cover GPU requirements and model export. The posts belong to their authors
and are excluded from this repository. [Hugging Face](https://huggingface.co/charlesv11/dross) hosts the browser model
and two larger models that the extension does not use. The [marks service](server/README.md) handles opt-in submissions.

</details>

## Documentation

- [Compass](docs/COMPASS.md): what counts as slop
- [Research](docs/RESEARCH.md): what exists, how X's own algorithm treats slop, and what detection can and can't do
- [Plan](docs/PLAN.md): how Dross works and what comes next
- [Measurements](docs/MEASUREMENTS.md): what has been measured, and what hasn't
- [Changes](CHANGELOG.md): what is new in each version
- [Security](SECURITY.md): security guarantees and private reporting

## Contributing and support

Report [bugs and wrong verdicts](https://github.com/Conifer-Development/dross/issues/new/choose) or
[report security issues privately](SECURITY.md). See [Contributing](CONTRIBUTING.md) for the required
[checks](.github/workflows/check.yml). Never commit X posts without their authors' consent.

## License

Dross is released under the [MIT license](LICENSE). Some phrase lists come from FeedHive and the small model starts from BGE-small, see
[NOTICE](NOTICE). The Conifer name and mark belong to Conifer.

<br>

<p align="center">
  <a href="https://www.conifer.build"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/mark.svg"><img src="assets/readme/mark-light.svg" width="44" alt="Conifer"></picture></a><br>
  Made by <a href="https://www.conifer.build">Conifer</a> &nbsp;·&nbsp; <a href="https://x.com/coniferbuild">X</a> &nbsp;·&nbsp; <a href="https://huggingface.co/charlesv11/dross">Hugging Face</a>
</p>
