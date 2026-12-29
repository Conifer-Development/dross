# The server

Receives the marks people chose to send, and deletes them when they change their mind. It is a
[Cloudflare Worker](https://developers.cloudflare.com/workers/) with a D1 database. [PRIVACY.md](../PRIVACY.md) is what people are
promised: a change here must keep it true.

**It isn't running yet.** Until it is, marks wait on people's devices.

## Test it

```sh
npm ci
npm run types
npm test      # against a real database on your computer
```

## Start it

```sh
npx wrangler login
npx wrangler d1 create dross-marks                     # put the id it prints in wrangler.jsonc
npx wrangler d1 migrations apply dross-marks --remote
npx wrangler deploy
```

The address, `api-dross.conifer.build`, is in `wrangler.jsonc` and in `extension/src/marks.ts`.

## Read the marks

```sh
npx wrangler d1 execute dross-marks --remote --json --command "SELECT * FROM marks" > marks.json
```

Anyone can send marks, so treat them as opinions:

- **Count people, not marks.** Take at most a few hundred from one sender, and trust a post more when several senders agree.
- **Look at a sample by hand** before training on a new batch.
- **Leave out posts that are gone from X.** Their authors took them back.
- **Keep some senders out of training,** and measure on those.
- **Never put this file in the repo.**

## Limits

One request holds 20 marks of up to 4,000 characters each. One sender can keep 5,000 marks, and one address can make about 30 requests a
minute. The table holds a hash of the sender's code, so a copy of it can't be used to delete or change marks.
