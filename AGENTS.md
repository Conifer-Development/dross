# Dross

An open source browser extension that labels or filters slop and spam on X. Read `docs/PLAN.md` first. `docs/COMPASS.md`
says what counts as slop, and labels, rules and cut-offs follow it. The evidence is in
`docs/RESEARCH.md` and the results are in `docs/MEASUREMENTS.md`.

- `engine/`: the scorer, in Blood. The order of signals in `score.blood` must match `SIGNALS` in `extension/src/engine.ts`
  and `tools/engine.mjs`.
- `extension/`: the page script and popup, in TypeScript. Only `page.ts` knows X's markup, for X's older and newer site.
  `whole.ts` runs among X's own scripts and only reads the text X cut at "Show more", which X has already loaded.
- `extension/src/taste.ts`: what one person's marks teach, on their device. `marks.ts` saves and sends them.
- `server/`: receives the marks people chose to send. It has its own `package.json`.
- `judge/`: **switched off since 0.8.1.** The website and the extension don't mention it. Its two models are on the
  Hugging Face page in `large/`, which says the extension doesn't use them. The server for a second look, in
  Python, with two large models. `seen_format.py` builds the prompt their scores and cut-offs were measured with: don't change what it
  does. Their scales are in `judge/README.md` and their cut-offs in `extension/src/model.ts`. New weights need both again.
- `site/`: the website, dross.conifer.build. `tools/site.mjs` builds it and the files it hands out. It is one screen: the
  headline and the downloads. `tests/site.mjs` installs that file and checks it cleans a feed with no setup.
- `npm run build` leaves the second look out. `node tools/build.mjs --second-look` builds a copy with it in `dist/second-look`, and
  `DIST=dist/second-look` tests that copy.
- `tests/`: installs Dross in Chromium and Firefox on a page built like each of X's sites. Its posts are made up.
- `extension/src/model.ts`: the learned model and how it decides together with the signals. Scripts import this same file.
- `tools/`: build, packing, release, training and measuring scripts. After changing phrases, points, features or the model,
  rerun `tools/measure.mjs` and update the table. A new `extension/model.bin` needs a new `tests/network.json`
  from the same export, new cut-offs in `model.ts`, and a new
  `extension/ordinary.bin` from `tools/train/ordinary.mjs`.
- `README.md`: `tools/pictures.mjs` draws its banner, popup and graphs. Keep the graphs equal to `docs/MEASUREMENTS.md`.
- `tools/hub/`: the Hugging Face page, charlesv11/dross, with the small model and the two large ones. `gather.py` puts the upload together.
  Keep its numbers equal to the model alone.

## Rules

- Dross hides posts on the page. It never blocks, mutes, reports, likes or calls X's endpoints for the user.
- Send marks only for posts the person marked and only if they agreed to send marks.
- The Dross people install has no second look. Should it return: only with a separate yes may Dross send unsure posts to the
  chosen server, with a public quote, picture count and up to five earlier public posts by that author from this tab. Never send names, handles or identifiers for this.
- Never send direct messages, locked posts or posts whose visibility is unknown. `PRIVACY.md` says what is sent. Keep it true.
- Every hidden post has a reason the user can see and undo.
- Say "reads like slop", never "written by AI". The evidence doesn't support the second claim.
- Only claim accuracy you measured on X posts. Give the share of good posts wrongly hidden and the post length.
- Never commit posts collected from X without the author's consent.
- Check a pattern list's license before copying from it.
- Choose cut-offs on posts the model did not learn from. Report those numbers, and say who judged the posts.

## Releases

- `main` only takes changes that pass `.github/workflows/check.yml`: engine, types, build, posts, both browsers, and a real
  install, update and removal in Google Chrome. Never skip or loosen a check to get a change in.
- A release reaches every installed copy by itself, so follow [docs/RELEASING.md](docs/RELEASING.md) and write the
  `CHANGELOG.md` entry for the people who use Dross.
- Pin GitHub Actions to a full commit. Give each job only the permissions it needs.
- The signing key is never in this repo, a log or a sandbox. An update must carry the id in `tools/release.mjs`.

## Blood

- The scoring engine is Blood 0.0.23. Blood is newer than your training data: run `blood guide`, `blood guide std` and
  `blood guide ffi`, and read `~/.blood/toolchains/v0.0.23/share/skill/SKILL.md` first.
- Every `@export` name must also be listed in `ffi.symbols` in `package.blood`.
- Loop: edit, then `blood test`. Before handing over: `blood check`, `blood lint` and `blood build`.

## Boat

Run builds, tests and browsers in a Boat sandbox, not on this computer. Docs: https://docs.boat.dev/llms.txt

- Create: `id=$(boat new --no-env --type large --json | jq -r 'select(.event=="ready") | .id')`. `--no-env` keeps the
  account's logins and secrets out.
- Copy: `boat push "$id" .`
- Run: `boat exec "$id" --cwd <folder> --timeout 100 "<command>"` (the default timeout is 30 s)
- Check: `npm ci`, `npm run engine`, `npm run types`, `npm run build`, then `FIREFOX=<path> npm test`
- Server: in `server/`, `npm ci`, `npm run types`, `npm test`
- Judge: in `judge/`, `python -m pytest -q` (needs no weights or graphics card)
- Installer: `npm run pack`, then `DROSS_SYSTEM_TEST=1 xvfb-run npm run test:install`, only in a sandbox. Install Google's own
  Chrome package first: Boat's "Google Chrome" is a Chromium build that reads Chromium's folder.
- When done: `boat stop "$id"` or `boat delete "$id" --yes`
