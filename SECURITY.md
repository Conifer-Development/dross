# Security

Report a problem privately through [GitHub's form](https://github.com/Conifer-Development/dross/security/advisories/new).
Please keep reports out of public issues. Only the latest version receives fixes. Linux installer releases update automatically.

Report any violation of these guarantees.

- **Sharing marks requires consent.** [PRIVACY.md](PRIVACY.md) lists the data sent. Dross never sends locked posts or direct messages.
  The browser checks GitHub for updates to Linux installer releases.
- **The page script only runs on x.com and twitter.com.** Dross only connects to the server that receives
  marks, over HTTPS.
- **It never acts for you on X.** It doesn't block, mute, report, like or call X's endpoints.
- **A post can't run code** or change your settings through Dross. Post text is only ever read as text.
- **Linux releases are signed.** The browser rejects updates signed with a different key. Each release also
  carries a [build attestation](https://docs.github.com/actions/security-for-github-actions/using-artifact-attestations):
  `gh attestation verify dross.crx --repo Conifer-Development/dross`.
