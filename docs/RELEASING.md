# Releasing

Installed copies read `updates.xml` from the newest GitHub release every few hours and update by themselves. So a release
reaches people without a further step, and a bad one does too.

## Each release

1. Raise `version` in `package.json` with `npm version <x.y.z> --no-git-tag-version`.
2. Add an entry to `CHANGELOG.md`, written for the people who use Dross. The release refuses to run without one.
3. If phrases, points or the model changed, rerun the measurements and update `docs/MEASUREMENTS.md`.
   For a new model, also update and upload its Hugging Face page with `tools/hub/gather.py`.
4. Merge to `main` once the checks pass, then tag it: `git tag v<x.y.z> && git push origin v<x.y.z>`.

The tag runs every check again. It then signs the files that passed, attests where they were built, and publishes them.

## The website

`npm run build && npm run site && npm run test:site`, then `npx wrangler deploy`, puts [the site](https://dross.conifer.build) and its
downloads online. Do this after each release. Copies from the site don't update by themselves: people drop the new file on their
extensions page, and it replaces the old one because `tools/site.mjs` gives every version the same id.

## If a release is bad

Browsers never go back to a lower version. Fix or revert, raise the version and release again. To stop the spread first,
mark the previous release as the latest: copies that haven't updated then stay where they are.

## Once, before the first release

- **Make the repository public.** Browsers download updates without signing in, so a private repository can't update anyone.
- **Make a `release` environment** in the repository settings, allow only `v*` tags, and add a reviewer.
- **Add the signing key** to that environment as `DROSS_SIGNING_KEY`. It was made by the first `npm run pack` and lives in
  `~/.config/dross/signing-key.pem`. Keep a second copy somewhere safe: without it, no installed copy can update again.
- **Protect `main`:** require the Check workflow and a pull request.

## Stores

The Chrome and Firefox stores bring one-click installs and updates to Windows, Mac and Firefox. Upload `dross-chrome.zip`
and `dross-firefox.zip` from the release. A store copy has its own id and updates through the store. Dross is in neither yet.
