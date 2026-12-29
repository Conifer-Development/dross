# Security

Report a problem privately through [GitHub's form](https://github.com/Conifer-Development/dross/security/advisories/new).
Please don't open a public issue for it. Only the newest version gets fixes, and installed copies update to it by themselves.

What Dross promises, and what counts as a security problem when it breaks:

- **Sending marks and asking for a second look each need a separate yes.** [PRIVACY.md](PRIVACY.md) says what is sent.
  Neither may send locked posts or direct messages. The browser itself checks GitHub for updates.
- **The page script only runs on x.com and twitter.com.** A second look needs permission for the server you choose.
  Dross uses HTTPS except on localhost and refuses redirects.
- **It never acts for you on X.** It doesn't block, mute, report, like or call X's endpoints.
- **A post can't run code** or change your settings through Dross. Post text is only ever read as text.
- **Updates are signed.** The browser refuses one that isn't signed with the key of the copy you installed. Each release also
  carries a [build attestation](https://docs.github.com/actions/security-for-github-actions/using-artifact-attestations):
  `gh attestation verify dross.crx --repo Conifer-Development/dross`.
