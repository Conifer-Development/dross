# Privacy

**Dross reads your feed on your device.** Nothing leaves it unless you choose to send your marks, which starts off.
Dross has no accounts, ads or analytics.

## What stays on your device

Your settings, the posts you marked and what Dross learned from them. Removing Dross deletes all of it.

## Sending marks

After your first mark, Dross asks once whether to send your marks. The answer is no until you say yes. You can change it in the
popup at any time. For each post you mark, Dross then sends:

- up to 4,000 characters of the post's text, including the part behind "Show more", and its number on X, which leads to the post and its author
- your verdict: slop or not slop
- whether it is a reply, and the score the model gave it
- the version of Dross, and a random code made for your copy

This sends no name or X account of yours, unmarked posts or posts from locked accounts. The random code keeps your marks together, so
that you can delete them. Your internet address reaches the server, as with any website, and is used to stop floods. Dross doesn't
store it. The server runs on Cloudflare.

## What marks are used for

To train and test Dross's model. Marks aren't sold or shown to anyone else, and the posts are never published. Dross's use of this
data follows the Chrome Web Store
[User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including its Limited Use requirements.

## How to delete your marks

- **One mark:** choose "Undo" next to it in the popup.
- **All of them:** turn off "Send my marks", or choose "Forget all of them".

This deletes them from the server. If you are offline, Dross does it the next time it can. **Do this before you remove Dross,**
because afterwards nothing is left that says which marks were yours. Models already trained aren't trained again.

If you wrote a post and want it out, or have a question, open an
[issue](https://github.com/Conifer-Development/dross/issues), or write privately through
[GitHub's form](https://github.com/Conifer-Development/dross/security/advisories/new).
