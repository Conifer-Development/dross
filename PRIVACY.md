# Privacy

**Dross reads your feed on your device.** Sending marks and asking for a second look are separate choices. Both start off.
Dross has no accounts, ads or analytics.

## What stays on your device

Your settings, the posts you marked and what Dross learned from them. Removing Dross deletes all of it.

## A second look

There is no built-in server. To ask for a second look, enter the address of a server you trust in the popup and turn on
"Ask a second time about unsure posts". You can turn it off there at any time. That also takes back the browser's permission to
reach that server.

Dross asks only about public posts the model on your device is unsure of, about 1 in 5, in places you turned on. It skips your own
posts, accounts you allow, posts you marked and copies it recognizes. It never sends direct messages or posts from locked accounts.
If it can't tell whether a post is public, or which account is yours, it sends nothing. On X's newer website it can't tell which
account is yours yet, so a second look does nothing there.

The server gets the first 2,000 characters of the post's text, including the part X hides behind "Show more". It can also get the text of a public quote, a picture count and up to five earlier public
posts by the same author that X showed in this tab while the switch was on. Dross sends no pictures, author names, account
handles, post numbers, cookies or version. In the text, every @mention becomes "@someone", and links to X are left out. The words
themselves can still give someone away. As with any website, the server sees your internet address and which browser you use.
Firefox also adds an address that is different for every copy of Dross, so a server can tell that requests come from the same copy.

The server returns a score. Whoever runs it decides what it keeps. Conifer runs a small trial server for people it invites, on Modal,
which passes requests through without storing them. The trial server saves and logs no posts. For ten minutes it remembers scores, under
codes that can't be turned back into the post. Each person's address holds a key of their own, so the server can tell who asks. Dross holds earlier posts in memory until you turn this off or
close the tab. It never saves these requests to disk.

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
