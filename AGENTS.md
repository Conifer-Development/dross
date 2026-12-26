# Dross

An open source browser extension that labels or filters slop and spam on X. Read `docs/PLAN.md` first. The evidence is in
`docs/RESEARCH.md` and the results are in `docs/MEASUREMENTS.md`.

- `engine/`: the scorer, in Blood. The order of signals in `score.blood` must match `SIGNALS` in `extension/src/engine.ts`
  and `tools/engine.mjs`.
- `extension/`: the page script and popup, in TypeScript. Only `page.ts` knows X's markup.
- `tests/`: installs Dross in Chromium and Firefox on a page built like X. Its posts are made up.
- `tools/`: build and measuring scripts. After changing phrases or points, rerun `tools/measure.mjs` and update the table.

## Rules

- Dross hides posts on the page. It never blocks, mutes, reports, likes or calls X's endpoints for the user.
- Post text never leaves the device.
- Every hidden post has a reason the user can see and undo.
- Say "reads like slop", never "written by AI". The evidence doesn't support the second claim.
- Only claim accuracy you measured on X posts. Give the share of good posts wrongly hidden and the post length.
- Never commit posts collected from X without the author's consent.
- Check a pattern list's license before copying from it.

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
- When done: `boat stop "$id"` or `boat delete "$id" --yes`
