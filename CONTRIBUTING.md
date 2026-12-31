# Contributing to Dross

Report [bugs and wrong verdicts](https://github.com/Conifer-Development/dross/issues/new/choose)
with a synthetic example. Report [security issues privately](SECURITY.md).
Never commit posts collected from X without the author's consent.

## Build and test

Fork the repository and work on a branch. You need Linux, Node 24, clang, wasm-ld (`lld`),
[Blood](https://blood-lang.org) 0.0.23 and Firefox.

```sh
npm ci
npm run engine
npm run types
npm run build
npx playwright install chromium
FIREFOX="$(readlink -f "$(command -v firefox)")" npm test
```

For the website, run `npm run site && npm run test:site` after building the extension.
For the marks service, run `npm ci && npm run types && npm test` in `server/`.
Leave the installer test (`npm run test:install`) to CI. It changes system files, so run it only in a
disposable virtual machine.

## Changes to filtering

Use the [classification criteria](docs/COMPASS.md) and add synthetic regression cases in
`tests/posts.mjs`. After changing phrases, points, features or the model, rerun
`tools/measure.mjs` and update [Measurements](docs/MEASUREMENTS.md).

## Pull requests

Open the pull request against `main`. Describe the change and the checks you ran.
Every check in [check.yml](.github/workflows/check.yml) must pass before a merge. A maintainer approves
the first run for new contributors. For a large change, open an issue first.
