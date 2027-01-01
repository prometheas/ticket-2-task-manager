# ticket-2-task-manager
An extensible cross-browser extension designed to send tickets from your browser to your task manager app

## Status

Pre-release. M5 is implemented: the extension sends Jira Cloud and GitHub Issues tickets to
OmniFocus and Apple Reminders. Chrome, Firefox and Safari builds come from one commit (Firefox
unsigned, Safari ad-hoc signed with no Developer ID). The hand smoke test on Firefox and Safari is
still pending, and Apple Reminders over CalDAV has not yet been tried against a real iCloud account.

What works:

- A "Send to ..." pill on ticket pages, with a review panel to edit the task before sending.
- An options page for tracker accounts (Jira, GitHub), task app accounts and task templates. Jira
  can have several accounts.
- Jira Cloud tickets. An optional API token is used for fetching ticket details in place of the
  browser session.
- GitHub issues and pull requests on github.com. A personal access token is optional; you need it
  for private repositories and to show who you are.
- Two OmniFocus delivery channels, chosen per account: URL scheme (`omnifocus:`) and Mail Drop.
- Two Apple Reminders delivery channels, chosen per account: a Shortcut you build (`shortcuts:`)
  and iCloud CalDAV with an app-specific password.

Tokens and passwords are kept in local extension storage, unencrypted.

Not there yet:

- Signed builds and store listings.
- Linear, Todoist, Things; GitHub Enterprise.
- Self-hosted Jira (custom hosts).

## Try it

You need [Nix](https://nixos.org/) with flakes enabled.

1. Install dependencies and build:
   `nix develop -c pnpm install`, then `nix develop -c pnpm build`.
2. In `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and select
   `apps/extension/.output/chrome-mv3`.
3. Open the extension's options page (Details, then "Extension options") and add a task app and
   a tracker, as below.
4. Open a ticket page and click the pill.
5. To remove a tracker account and its token, choose Edit, then Forget. A site you visit again
   is added again.

### Trackers

- **Jira Cloud:** open a ticket page while signed in, or choose "Add Jira site" and enter the
  host, such as `acme.atlassian.net`. Optionally, choose Edit on the account and set your email
  and an API token.
- **GitHub:** visit an issue or pull request page, which adds the site, or choose
  "Add GitHub site" and enter `github.com`. Optionally, choose Edit on the account and set a
  personal access token; a fine-grained token with Issues: read-only is enough. You need it for
  private repositories and to show who you are (from your next visit).

### Task apps

- **OmniFocus:** choose "Add OmniFocus" and pick the delivery channel. Mail Drop also needs your
  Mail Drop address.
- **Apple Reminders, Shortcut (Reminders on this device):** build the Shortcut from
  [the recipe](docs/PROVIDERS.md#apple-reminders-shortcut-recipe), then choose
  "Add Apple Reminders". If you named it something else, enter that as "Shortcut name". The
  recipe as written files every reminder in the list you picked while building it, so
  "Default list" and the task's project have no effect on this channel.
- **Apple Reminders, iCloud CalDAV (app-specific password):** choose "Add Apple Reminders", pick
  this as "Delivery", enter your "Apple Account email", leave "CalDAV server" blank and save.
  Then choose Edit, set the "App-specific password" and press "Test", which names the reminder
  lists it can reach.

Before you use the CalDAV channel: an Apple app-specific password is not limited to Reminders. It
covers Calendar, Contacts and Mail for your whole Apple Account, and the extension stores it
unencrypted on this device. You can revoke it at account.apple.com, under Sign-In and Security.
On a tested iCloud account (2027-01-01), CalDAV reached only legacy copies of upgraded Reminders
lists: each named with a trailing warning sign and holding Apple's placeholders. A reminder sent
there is stored but never shows in the Reminders app. Test and send refuse those legacy lists.
Use the Shortcut channel for iCloud Reminders; see decision 5 in `docs/ROADMAP.md`.
`scripts/icloud-caldav-probe.sh` lists what your account exposes over CalDAV and, only if you confirm,
writes one test reminder to the list you pick, reads it back and deletes it.

### Other browsers

For Firefox, run `nix develop -c pnpm build:all` and load
`apps/extension/.output/firefox-mv2` as a temporary add-on; the steps are in
[the smoke checklist](docs/SMOKE-CHECKLIST.md).

For Safari (macOS with Xcode), run `nix develop -c pnpm build:all`, then
`nix develop -c pnpm safari:xcode --xcodebuild` to build the app, ad-hoc signed
(no Developer ID). This needs an accepted Xcode license; the steps to enable it in Safari are in
[the smoke checklist](docs/SMOKE-CHECKLIST.md).

### Demo

To try it without real accounts, run `nix develop -c pnpm demo` and open
`http://localhost:4173/browse/DEMO-42` (Jira) or `http://localhost:4173/octo/demo/issues/7`
(GitHub). For the CalDAV channel, set "CalDAV server" to `http://localhost:4173/caldav/`; any
email and password will do.

## Delivery limits

The extension cannot confirm delivery through a URL scheme, a Shortcut or Mail Drop: it hands the
task to OmniFocus, Shortcuts or your mail app, and with Mail Drop you still have to send the
message. CalDAV is the exception: the server confirms that the reminder was stored.

## Adding a provider

See [the provider authoring guide](docs/PROVIDERS.md).
