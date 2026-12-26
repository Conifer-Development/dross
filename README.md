<img src="assets/icon.svg" width="64" height="64" alt="">

# Dross

Dross is the scum you skim off molten metal. This project skims it off X.

Dross will be an open source browser extension that finds slop and spam in your X feed, hides it, and tells you why.
Posts are scored on your computer. Nothing you read is sent anywhere.

**Status: research.** There is no extension to install yet. A small test shows that the scoring engine, written in
[Blood](https://blood-lang.org) and compiled to WebAssembly, runs inside Chromium and Firefox extensions.

- [Research](docs/RESEARCH.md): what exists, what detection can and can't do, X's rules, and the languages
- [Plan](docs/PLAN.md): how Dross will work and what gets built first
- [`spike/`](spike): the browser test

## License

MIT
