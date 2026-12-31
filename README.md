# ticket-2-task-manager
An extensible cross-browser extension designed to send tickets from your browser to your task manager app

## Status

Pre-release. M3 is implemented: Chrome only, sends Jira Cloud tickets to OmniFocus, with
multiple Jira accounts.

What works:

- A "Send to ..." pill on ticket pages, with a review panel to edit the task before sending.
- An options page for Jira accounts, task app accounts and task templates.
- An optional Jira API token, used for fetching ticket details in place of the browser
  session. It is kept in local extension storage, unencrypted.
- Two OmniFocus delivery channels, chosen per account: URL scheme (`omnifocus:`) and Mail Drop.

Not there yet:

- Firefox and Safari builds.
- Other trackers and task apps.
- Self-hosted Jira (custom hosts).

## Try it

You need [Nix](https://nixos.org/) with flakes enabled.

1. Install dependencies and build:
   `nix develop -c pnpm install`, then `nix develop -c pnpm build`.
2. In `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and select
   `apps/extension/.output/chrome-mv3`.
3. Open the extension's options page (Details, then "Extension options"), choose
   "Add OmniFocus" and pick the delivery channel. Mail Drop also needs your Mail Drop address.
   You can also add a Jira Cloud site here by host, such as `acme.atlassian.net`.
4. Open a ticket page on your Jira Cloud site while signed in. Optionally, edit the Jira
   account on the options page and set your email and an API token; ticket details are then
   fetched with the token.
5. To remove a Jira account and its token, choose Edit, then Forget. A site you visit again
   while signed in is added again.

To try it without a real tenant, run `nix develop -c pnpm demo` and open
`http://localhost:4173/browse/DEMO-42`.

The extension cannot confirm delivery through the URL scheme or Mail Drop: it hands the task
to OmniFocus or your mail app, and with Mail Drop you still have to send the message.
