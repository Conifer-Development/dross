# Dross

An open source browser extension that hides slop and spam on X. Read `docs/PLAN.md` first. The evidence behind it is in
`docs/RESEARCH.md`.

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

- Create: `id=$(boat new --json | jq -r 'select(.event=="ready") | .id')`
- Copy: `boat push "$id" .`
- Run: `boat exec "$id" --cwd <folder> --timeout 100 "<command>"` (the default timeout is 30 s)
- When done: `boat stop "$id"` or `boat delete "$id" --yes`
