# Smoke checklist

A hand check of the built extension in each browser. Run all of it on one commit and record the
results in the table at the end.

## Build

Inside a fresh worktree, first run `nix develop -c pnpm install`.

- Build all three browsers: `nix develop -c pnpm build:all`.
- Start the demo server and leave it running: `nix develop -c pnpm demo`.
- Test pages: `http://localhost:4173/browse/DEMO-42` (Jira) and
  `http://localhost:4173/octo/demo/issues/7` (GitHub).
- Check 8 needs macOS. The Shortcut itself is in
  [the provider guide](PROVIDERS.md#apple-reminders-shortcut-recipe).

## Chrome

Load:

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose "Load unpacked" and select `apps/extension/.output/chrome-mv3`.

Checks:

1. The pill appears on DEMO-42.
2. The panel opens with the ticket title and `full details`.
3. "Add one" in the panel (the gear icon once a task app exists) opens the options page in a tab.
4. On the options page, choose "Add OmniFocus" with the URL scheme channel. Send from the panel:
   the browser asks to open OmniFocus. Accept, then confirm a task titled
   `DEMO-42: Checkout button unresponsive on iOS Safari` appears in the OmniFocus inbox, with
   the ticket URL in its note.
5. On the Jira account choose Edit, set an API token, reload the options page and choose Edit
   again: the token reads `Set`.
6. On the Jira account choose Edit, then Forget, and confirm: the card disappears.
7. The pill appears on `http://localhost:4173/octo/demo/issues/7` with `octo/demo#7`.
8. On the options page, choose "Add Apple Reminders" with Delivery "Shortcut (Reminders on this
   device)". Send from DEMO-42 to it: the browser asks to open Shortcuts.
9. Choose "Add Apple Reminders" again with Delivery "iCloud CalDAV (app-specific password)",
   CalDAV server `http://localhost:4173/caldav/` and any email, and save. On that account choose
   Edit, set any App-specific password, then press Test: the message starts
   `Found 2 reminder lists`.
10. From `http://localhost:4173/octo/demo/issues/7`, send with the OmniFocus account from check 4
    (URL scheme channel): the browser asks to open OmniFocus. Accept, then confirm a task titled
    `octo/demo#7: Checkout button unresponsive on iOS Safari` appears in the OmniFocus inbox.

## Firefox

Load:

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose "Load Temporary Add-on" and pick `apps/extension/.output/firefox-mv2/manifest.json`.

Temporary add-ons are removed when Firefox quits. The manifest has a gecko id, so storage carries
over when you reload the add-on. Do not count on it surviving a quit: Firefox clears an
extension's storage on uninstall unless `extensions.webextensions.keepStorageOnUninstall` and
`extensions.webextensions.keepUuidOnUninstall` are `true` in `about:config`.

Checks:

1. The pill appears on DEMO-42.
2. The panel opens with the ticket title and `full details`.
3. "Add one" in the panel (the gear icon once a task app exists) opens the options page in a tab.
4. On the options page, choose "Add OmniFocus" with the URL scheme channel. Send from the panel:
   the browser asks to open OmniFocus (Firefox shows an OS prompt; this step is one of the most
   likely to differ). Accept, then confirm a task titled
   `DEMO-42: Checkout button unresponsive on iOS Safari` appears in the OmniFocus inbox, with
   the ticket URL in its note.
5. On the Jira account choose Edit, set an API token, reload the options page and choose Edit
   again: the token reads `Set`.
6. On the Jira account choose Edit, then Forget, and confirm: the card disappears.
7. The pill appears on `http://localhost:4173/octo/demo/issues/7` with `octo/demo#7`.
8. On the options page, choose "Add Apple Reminders" with Delivery "Shortcut (Reminders on this
   device)". Send from DEMO-42 to it: the browser asks to open Shortcuts.
9. Choose "Add Apple Reminders" again with Delivery "iCloud CalDAV (app-specific password)",
   CalDAV server `http://localhost:4173/caldav/` and any email, and save. On that account choose
   Edit, set any App-specific password, then press Test: the message starts
   `Found 2 reminder lists`.
10. From `http://localhost:4173/octo/demo/issues/7`, send with the OmniFocus account from check 4
    (URL scheme channel): the browser asks to open OmniFocus. Accept, then confirm a task titled
    `octo/demo#7: Checkout button unresponsive on iOS Safari` appears in the OmniFocus inbox.

## Safari

Load:

1. Build the app: `nix develop -c pnpm safari:xcode --xcodebuild`. This needs Xcode and an
   accepted Xcode license (`sudo xcodebuild -license accept`).
2. Open `apps/safari/build/Build/Products/Debug/Ticket to Task.app` once.
3. In Safari, open Settings, then Developer (if that tab is missing, turn on "Show features for
   web developers" under Advanced), and allow unsigned extensions. Safari turns this off again
   when it quits.
4. Under Settings, then Extensions, enable the extension and allow it on `localhost`. Grant it
   access to `icloud.com` when asked (the CalDAV channel needs it for a real account).

Checks:

1. The pill appears on DEMO-42.
2. The panel opens with the ticket title and `full details`.
3. "Add one" in the panel (the gear icon once a task app exists) opens the options page in a tab.
   The Safari manifest has no `open_in_tab` (WXT strips it), so confirm how Safari opens it.
4. On the options page, choose "Add OmniFocus" with the URL scheme channel. Send from the panel:
   the browser asks to open OmniFocus (Safari shows an OS prompt; this step is one of the most
   likely to differ). Accept, then confirm a task titled
   `DEMO-42: Checkout button unresponsive on iOS Safari` appears in the OmniFocus inbox, with
   the ticket URL in its note.
5. On the Jira account choose Edit, set an API token, reload the options page and choose Edit
   again: the token reads `Set`.
6. On the Jira account choose Edit, then Forget, and confirm: the card disappears.
7. The pill appears on `http://localhost:4173/octo/demo/issues/7` with `octo/demo#7`.
8. On the options page, choose "Add Apple Reminders" with Delivery "Shortcut (Reminders on this
   device)". Send from DEMO-42 to it: the browser asks to open Shortcuts.
9. Choose "Add Apple Reminders" again with Delivery "iCloud CalDAV (app-specific password)",
   CalDAV server `http://localhost:4173/caldav/` and any email, and save. On that account choose
   Edit, set any App-specific password, then press Test: the message starts
   `Found 2 reminder lists`.
10. From `http://localhost:4173/octo/demo/issues/7`, send with the OmniFocus account from check 4
    (URL scheme channel): the browser asks to open OmniFocus. Accept, then confirm a task titled
    `octo/demo#7: Checkout button unresponsive on iOS Safari` appears in the OmniFocus inbox.

## Results

Fill in by hand: pass or fail, with a note below the table for any failure.

Date:

Commit:

| Browser | 1 Pill | 2 Panel | 3 Options | 4 OmniFocus | 5 Token | 6 Forget | 7 GitHub | 8 Shortcut | 9 CalDAV | 10 GitHub to OmniFocus |
| ------- | ------ | ------- | --------- | ----------- | ------- | -------- | -------- | ---------- | -------- | ---------------------- |
| Chrome  |        |         |           |             |         |          |          |            |          |                        |
| Firefox |        |         |           |             |         |          |          |            |          |                        |
| Safari  |        |         |           |             |         |          |          |            |          |                        |
