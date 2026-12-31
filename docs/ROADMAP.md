# ticket-2-task-manager: road to beta

Draft 2026-12-22, decisions updated 2026-12-30. Successor to jira-2-omnifocus (Jira detail page -> "Send to OmniFocus" button, Mail Drop support; limitation: detail page only).

Goals: TypeScript; Chrome, Firefox, Safari; provider-neutral interfaces; many ticket trackers, many task apps; multiple accounts per tracker.

## Milestones (each ends in a tagged, installable build)

### M0. Foundation
- Toolchain: pnpm, TS strict, cross-browser MV3 framework (WXT preferred; Plasmo alternative), Vitest, lint/format, EditorConfig.
- CI: GitHub Actions lint + test + build zip per browser on every PR. Branch protection on main. Conventional commits, squash merge.
- Repo docs: README rewrite, CONTRIBUTING, docs/adr/ for architecture decisions, this roadmap committed as docs/ROADMAP.md, issue and PR templates.
- Deliverable: empty extension that loads in Chrome and Firefox, CI green.

### M1. Core domain and provider contracts
- Neutral `Ticket` model (key, title, url, status, assignee, project, description, labels, priority, due).
- `TicketSource` contract: detect page, extract ticket from DOM and/or API, declare capabilities.
- `TaskSink` contract: capabilities (notes, due date, project, tags), auth needs, `send(task)`.
- `Account` model: provider id + instance (host) + identity + credential reference. Many per provider.
- Mapping layer: ticket -> task fields, user-editable template.
- Contract test suite every provider must pass. ADRs for each contract.
- Deliverable: `packages/core` with 100% contract coverage, no UI.

### M2. Walking skeleton (Chrome only)
- Jira Cloud source + OmniFocus sink, end to end. One account. Action button on ticket detail page, like predecessor.
- OmniFocus channel: decided (decision 4), one app with URL scheme or Mail Drop chosen per account.
- Storage of accounts and settings via `browser.storage`.
- Deliverable: dogfoodable Chrome build, replaces jira-2-omnifocus for you. (built 2026-12-30; dogfooding pending)

### M3. Accounts and settings
- Jira Cloud only (2026-12-30). Self-hosted Jira and custom hosts moved to M6.
- Options page: add/remove/edit accounts per tracker and per task app. Instance detection by host (which Jira am I on).
- Auth: session cookie passthrough, or an optional Jira API token. OAuth dropped. Credential storage policy: ADR 0008.
- Per-account defaults (target project, tags, template).
- Deliverable: multi-account Jira working; settings UX usable without reading docs. (built 2026-12-30; dogfooding pending)

### M4. Cross-browser
- Firefox build (manifest differences, `browser.*` polyfill or WXT shims), AMO signing for self-distribution.
- Safari build via `xcrun safari-web-extension-converter`, Xcode project, code signing. Needs Apple Developer account.
- CI matrix builds all three; manual smoke checklist per browser.
- Deliverable: three signed/unsigned installable builds from one commit.

### M5. Second provider on each side (proves neutrality)
- Second tracker: GitHub Issues or Linear (pick by your real use). Second task app: Things 3 (URL scheme), Todoist (REST), or Reminders is out (no web API).
- Rule: adding a provider touches only `packages/providers/<name>` plus a registry entry. If core changes, the contract was wrong; fix the contract.
- Deliverable: 2x2 matrix working, provider authoring guide in docs.

### M6. UX hardening
- Detection beyond detail page: boards, quick-view overlays, list pages (MutationObserver, SPA route changes). Was the predecessor's known limitation.
- Dedupe (already sent this ticket?), send history, retry/offline queue, clear error states.
- Keyboard shortcut, context menu entry, accessibility pass.
- Permission minimization: optional host permissions requested per account.
- Custom Jira hosts (Data Center) with optional host permissions and dynamic content-script registration.
- Deliverable: feature-complete alpha candidate.

### M7. Quality and trust
- Playwright e2e loading the built extension against fixture pages (recorded Jira HTML).
- Privacy policy, data-handling doc, no telemetry by default; opt-in diagnostics bundle for bug reports.
- Store listing assets: icons, screenshots, descriptions.
- Deliverable: release checklist passes end to end.

### M8. Alpha
- Unlisted Chrome Web Store, self-signed Firefox xpi, Safari via TestFlight or direct.
- 3 to 5 trusted testers. Feedback via GitHub issues with templates. Weekly triage.
- Exit: no P1 bugs for two weeks, install docs validated by a stranger.

### M9. Beta
- Public listings flagged beta on all three stores. Semver with changesets, release notes per tag.
- Stored-data migration path (account schema versioning) so beta users survive upgrades.
- Beta exit criteria defined up front: crash-free sessions, provider coverage, open-issue thresholds, then 1.0.

## Decisions

Settled during the spike (branch `spike/3-ux-prototype`, see `docs/SPIKE-NOTES.md`):

1. **Framework: WXT** (2026-12-22). Vite-based, MV3 for Chromium and MV2 for Firefox from one source, shadow-root UI helper proved itself.
2. **UI layer: React** (2026-12-22). Shared components across content script, popup and options worked; revisit only if bundle size bites.
3. **Repo shape: pnpm monorepo** (2026-12-22). `packages/core`, `packages/providers`, `apps/extension`.
4. **First pair: Jira Cloud + OmniFocus via URL scheme** (2026-12-29). Mail Drop stays as the second OmniFocus channel.
5. **Apple Reminders ships via a Shortcuts bridge in alpha** (2026-12-30), with a signed `.shortcut` for one-click import. iCloud CalDAV is the candidate for the real integration; decide by M5.

Still open:

6. Jira auth model for Server/DC (session vs API token vs OAuth). Cloud works on session cookies. Cloud only for now; decide with M6.
7. Safari: pay for the Apple Developer program now or defer to M4.
8. Telemetry stance (default none).
9. Credential encryption at rest. M3 ships plain `storage.local` (ADR 0008); revisit if a browser keystore API appears.
