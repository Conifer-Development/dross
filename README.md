<img src="assets/icon.svg" width="64" height="64" alt="">

# Dross

Dross is the scum you skim off molten metal. This browser extension skims it off X.

It scores each post on your device. When one reads like slop or spam, Dross either labels it or filters it, and says
why. Nothing you read is sent anywhere.

- **Label** (the default) adds a line above the post, such as "Reads like slop · Hook opener, Engagement bait".
- **Filter** folds clear cases into one line with a "Show" button. Less certain ones get a label.

A post is only folded when at least two different signals agree. "Allow" always leaves that account alone. The popup
sets how strict Dross is and where it runs: For You, replies and search are on, Following and profiles are off.

**Status: early.** It passes its tests in Chromium and Firefox on a page built like X. It has not been used on X itself
yet, and how much slop it catches is unknown. See [the measurements](docs/MEASUREMENTS.md).

## Build it

You need Linux, Node 24, clang, wasm-ld (package `lld`) and [Blood](https://blood-lang.org) 0.0.23.

```sh
npm ci
npm run engine   # tests the scoring engine and builds it to WebAssembly
npm run build    # writes dist/chrome and dist/firefox
```

- **Chrome, Edge, Brave:** open `chrome://extensions`, turn on Developer mode, choose "Load unpacked", pick `dist/chrome`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on", pick
  `dist/firefox/manifest.json`. Firefox removes it when it closes.

## Test it

```sh
npx playwright install chromium
FIREFOX=/path/to/firefox npm test
```

## Help measure it

Open the popup, then "Help measure Dross", and turn on the buttons. Each post gets "Slop" and "Fine". Your choices stay
in the browser until you export them.

## Read more

- [Research](docs/RESEARCH.md): what exists, how X's own algorithm treats slop, and what detection can and can't do
- [Plan](docs/PLAN.md): how Dross works and what comes next
- [Measurements](docs/MEASUREMENTS.md): what has been measured, and what hasn't

## License

MIT. Some phrase lists come from FeedHive, see [NOTICE](NOTICE).
