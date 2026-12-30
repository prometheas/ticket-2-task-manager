# ticket-2-task-manager

Cross-browser extension that sends tickets from your issue tracker to your personal task app. Successor to [jira-2-omnifocus](https://github.com/prometheas/jira-2-omnifocus), rebuilt in TypeScript with provider-neutral interfaces so any tracker can feed any task app, with as many accounts of each as you like.

> **Status: throwaway UX prototype** (see [issue #3](https://github.com/prometheas/ticket-2-task-manager/issues/3), the spike that produced this branch). Nothing here is final; the point is to kick the tires on the user experience before designing the real contracts. The roadmap to beta is in [docs/ROADMAP.md](docs/ROADMAP.md).

## What the prototype does

| Trackers (sources) | Task apps (sinks) |
|---|---|
| Jira Cloud (`*.atlassian.net`, plus any host you add) | OmniFocus via URL scheme or Mail Drop |
| GitHub Issues and pull requests | Things 3 via URL scheme |
| | Todoist via REST API token |
| | Apple Reminders via a Shortcut (macOS and iOS) |

- **In-page button** on any ticket page: one click sends with your defaults, the `▾` opens a review panel to edit title, note, tags, due date, project before sending.
- **Toolbar popup** shows the same for the current tab, plus recent sends.
- **Keyboard shortcut** `Alt+Shift+S` and a right-click menu entry.
- **Accounts discover themselves.** First time you open a ticket on a Jira site or GitHub while signed in, that site becomes a tracker account (with your identity, via `/rest/api/3/myself` or the page). Each site is its own account, so several Jira sites or logins coexist.
- **Per-account defaults.** Each tracker account can route to a specific task-app account, add tags, pick a template. Each task-app account can do the same.
- **Templates** with `{{placeholders}}` and a live preview.
- **Works on Jira boards**: the `?selectedIssue=` side panel is detected on SPA navigation without a reload.
- **Fidelity badge** shows whether the ticket came from the API, a page scrape, or just the URL.

## Layout

```
packages/core        provider-neutral types: Ticket, TaskDraft, TicketSource, TaskSink, accounts, templates, registry
packages/providers   the concrete sources and sinks listed above
apps/extension       the WXT extension: background, content script (in-page UI), popup, options
demo/ + scripts/     a fake Jira Cloud on http://localhost:4173 so you can try it without a real site
```

## Run it

Toolchain comes from the flake: `nix develop`, or `direnv allow` once. Node, pnpm, gh and Playwright browsers are all provided; nothing is expected on the host PATH. See `AGENTS.md`.

```sh
nix develop            # system toolchain from flake.nix
pnpm install
pnpm build             # Chrome  → apps/extension/.output/chrome-mv3
pnpm build:firefox     # Firefox → apps/extension/.output/firefox-mv2
pnpm demo              # fake Jira at http://localhost:4173/browse/DEMO-42
```

Load it:

- **Chrome / Arc / Edge**: `chrome://extensions` → Developer mode → *Load unpacked* → `apps/extension/.output/chrome-mv3`.
- **Firefox / Zen**: `about:debugging#/runtime/this-firefox` → *Load Temporary Add-on* → `apps/extension/.output/firefox-mv2/manifest.json`.
- **Safari**: not packaged in this spike. The build exists (`pnpm build:safari`); wrapping it needs Xcode and `xcrun safari-web-extension-packager`.

Then open <http://localhost:4173/browse/DEMO-42>, or any Jira / GitHub issue, and look bottom-right. Add a task app under the extension's options page first, or the button will send you there.

`pnpm dev` runs WXT in watch mode and opens a browser with the extension loaded.

## Try these

1. Demo issue → `▾` → review panel. Note the *full details* badge: the ticket came from the (fake) REST API.
2. Options → add *OmniFocus* (URL scheme) and *Things 3*. Back on the ticket, the pill now says *Send to OmniFocus*. One click sends.
3. Demo board <http://localhost:4173/board> → click a card. The URL gains `?selectedIssue=`; the pill follows.
4. Any public GitHub issue, e.g. [this repo's issue 3](https://github.com/prometheas/ticket-2-task-manager/issues/3).
5. A real Jira Cloud site you are signed into. It appears under *Ticket trackers* in options with your name.
6. Options → *Templates*: change the title template, watch the preview.

## Apple Reminders setup

Reminders has no "add" URL scheme, so the extension runs a Shortcut and hands it the task as JSON. Build it once in the Shortcuts app, named `Add Reminder from Ticket` (or any name you then enter in the account settings):

1. **Get Dictionary from** the input. Click the pale "Input" placeholder in that action and pick **Shortcut Input** explicitly. Left unbound, the first action receives nothing and the run fails with "No title was provided".
2. **Add New Reminder**. For each text field, click into it, pick the Dictionary variable, click the chip, and set *Get Value for Key*:
   - Title: `title`
   - Notes: `notes`
   - URL: `url`
   - Alert: Custom, date from `due` (Shortcuts skips a blank date)
   - Flag: `flagged`
   - Priority: leave empty
   - List: pick one in the action
3. **Tags** will not accept the key-extraction chip. Add a separate **Get Dictionary Value** action (Value for `tags` in Dictionary) above the Add action and drop its output, *Dictionary Value*, into the Tags field.
4. Nothing in the ⓘ panel needs enabling for URL or CLI runs.

Test without the extension from Terminal:

```sh
echo '{"title":"hello from cli","notes":"n","tags":["demo"]}' > /tmp/t2t.json
shortcuts run "Add Reminder from Ticket" --input-path /tmp/t2t.json
```

Payload keys: `title`, `notes`, `due` (YYYY-MM-DD), `list`, `flagged`, `url`, `tags` (a list). The first run from the extension asks you to allow it to open Shortcuts.

## Known gaps (on purpose)

- No tests, no CI, no store assets, no Safari wrapper.
- Jira Server/DC uses REST v2; the prototype only speaks v3 (Cloud). Adding a self-hosted site registers the content script, but extraction will fall back to scraping.
- OmniFocus and Things sends are fire-and-forget URL handoffs; the extension cannot confirm the task landed.
- Credentials (Todoist token, GitHub PAT) sit in `browser.storage.local`, unencrypted.
- Popup opened as a tab shows the empty state by design; use the toolbar button.
