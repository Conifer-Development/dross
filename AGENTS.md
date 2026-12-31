# Dross

An open source browser extension that labels or filters slop and spam on X. Read `docs/PLAN.md` first. `docs/COMPASS.md`
says what counts as slop, and labels, rules and cut-offs follow it. The evidence is in
`docs/RESEARCH.md` and the results are in `docs/MEASUREMENTS.md`.

- `engine/`: the scorer, in Blood. The order of signals in `score.blood` must match `SIGNALS` in `extension/src/engine.ts`
  and `tools/engine.mjs`.
- `extension/`: TypeScript content scripts and popup. Keep both versions of X's markup in `page.ts`.
  `whole.ts` runs in X's page context and reads only text already loaded behind "Show more".
- `extension/src/taste.ts`: learns from marks on the device. `marks.ts` saves and sends marks.
- `server/`: receives opt-in marks. It has its own `package.json`.
- `judge/`: Python server for a second review by two large models. **Disabled since 0.8.1.**
  Keep it out of the website and extension copy. The Hugging Face page in `large/` must state that the
  extension does not use these models. Preserve the behavior of `seen_format.py`. Its prompt determines
  the measured scores and cut-offs. Recalculate both scales (`judge/README.md`) and cut-offs
  (`extension/src/model.ts`) for new weights.
- `site/`: `tools/site.mjs` builds dross.conifer.build and the downloads. Keep the headline and downloads
  on one screen. `tests/site.mjs` installs the download and checks filtering without setup.
- `npm run build` leaves the second look out. `node tools/build.mjs --second-look` builds a copy with it in `dist/second-look`, and
  `DIST=dist/second-look` tests that copy.
- `tests/`: Chromium and Firefox integration tests use synthetic posts and fixtures for both versions of X.
- `extension/src/model.ts`: combines the model score with signals. Measurement scripts import the same file.
- `tools/`: build, packing, release, training and measuring scripts. After changing phrases, points, features or the model,
  rerun `tools/measure.mjs` and update the table. A new `extension/model.bin` needs a new `tests/network.json`
  from the same export, new cut-offs in `model.ts`, and a new
  `extension/ordinary.bin` from `tools/train/ordinary.mjs`.
- `README.md`: `tools/pictures.mjs` draws its banner, popup and graphs. Keep the graphs equal to `docs/MEASUREMENTS.md`.
- `tools/hub/`: the Hugging Face page, charlesv11/dross, with the small model and the two large ones. `gather.py` puts the upload together.
  Keep its numbers equal to the model alone.

## Rules

- Dross hides posts on the page. It never blocks, mutes, reports, likes or calls X's endpoints for the user.
- Send marks only with consent and only for posts the user marked.
- Standard builds exclude server review. If restored, require separate consent before sending uncertain posts to
  the chosen server. Context may include a public quote, picture count and up to five earlier public posts by
  the same author from this tab. Never include names, handles or identifiers in these requests.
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
