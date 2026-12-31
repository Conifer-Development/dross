# Marks service

This [Cloudflare Worker](https://developers.cloudflare.com/workers/) stores opt-in marks in D1 and
handles deletion requests. Changes must preserve the guarantees in [PRIVACY.md](../PRIVACY.md).

**Deployment pending.** Marks remain queued on the device until the service is available.

## Local tests

```sh
npm ci
npm run types
npm test      # uses a local D1 database
```

## Deployment

```sh
npx wrangler login
npx wrangler d1 create dross-marks                     # put the id it prints in wrangler.jsonc
npx wrangler d1 migrations apply dross-marks --remote
npx wrangler deploy
```

The address, `api-dross.conifer.build`, is in `wrangler.jsonc` and in `extension/src/marks.ts`.

## Export for training

```sh
npx wrangler d1 execute dross-marks --remote --json --command "SELECT * FROM marks" > marks.json
```

Anyone can submit marks. Review each batch before training.

- Limit each sender to a few hundred marks. Give more weight to agreement across senders.
- Inspect a sample manually.
- Exclude posts removed from X.
- Reserve some senders for evaluation only.
- Never commit the export.

## Limits

Each request accepts up to 20 marks of up to 4,000 characters each. Storage is limited to 5,000 marks per
sender and requests to about 30 per minute per address. D1 stores only a hash of the sender code, so an
export cannot authorize changes or deletions.
