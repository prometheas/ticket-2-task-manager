# ticket-2-task-manager
An extensible cross-browser extension designed to send tickets from your browser to your task manager app

## Status

Pre-release. M2 is implemented: a walking skeleton, Chrome only, that sends Jira Cloud
tickets to OmniFocus.

What works:

- A "Send to ..." pill on ticket pages, with a review panel to edit the task before sending.
- An options page for task app accounts and task templates.
- Two OmniFocus delivery channels, chosen per account: URL scheme (`omnifocus:`) and Mail Drop.

Not there yet:

- Firefox and Safari builds.
- Other trackers and task apps.
- Credential storage.

## Try it

You need [Nix](https://nixos.org/) with flakes enabled.

1. Install dependencies and build:
   `nix develop -c pnpm install`, then `nix develop -c pnpm build`.
2. In `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and select
   `apps/extension/.output/chrome-mv3`.
3. Open the extension's options page (Details, then "Extension options"), choose
   "Add OmniFocus" and pick the delivery channel. Mail Drop also needs your Mail Drop address.
4. Open a ticket page on your Jira Cloud site while signed in.

To try it without a real tenant, run `nix develop -c pnpm demo` and open
`http://localhost:4173/browse/DEMO-42`.

The extension cannot confirm delivery through the URL scheme or Mail Drop: it hands the task
to OmniFocus or your mail app, and with Mail Drop you still have to send the message.
