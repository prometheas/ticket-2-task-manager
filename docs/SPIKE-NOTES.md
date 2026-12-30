# Spike notes (2026-12-22)

What the throwaway prototype taught, to feed the proper M1 contract design.

## Shapes that felt right

- **Source = detect + extract + identify.** `detect(url, knownInstances)` is pure and synchronous, so the popup and the content script agree on what a ticket page is without a round trip. `extract` degrades api → dom → url and reports which one it got (`fidelity`), which the UI surfaces as a badge. `identify` is what makes account auto-discovery possible.
- **Sink = settingsFields + capabilities + send → SendResult.** Declaring `settingsFields` lets the options page render an add-account form per sink with zero sink-specific UI. `capabilities` hides fields the sink cannot take. `SendResult` has three shapes: `created` (API, we know it worked), `open-url` (URL scheme / mailto, fire-and-forget), `error`.
- **Account = (provider, instance, identity, settings, defaults).** Instance host as the natural key per tracker is what makes "many accounts per tracker" fall out for free. The same record shape works for sinks minus `instance`.
- **Defaults layer in a chain:** tracker account → sink account → global template. The engine resolves it in one function (`buildDraft`).

## Things the real design must settle

- **Content scripts get a thin API.** Only `runtime.sendMessage`/`getURL`/`id`, `storage`, and `i18n` are available there; `runtime.openOptionsPage`, `tabs`, `permissions` are not (found when the panel's Add one button silently failed). The real design should give the page UI a single message-based facade to the background and never call extension APIs from the content script directly. Same constraint in Firefox and Safari.
- **Where does `open-url` get executed?** Content script `location.assign` works everywhere but triggers Chrome's external-protocol prompt and, in headless, blocks input. Background `tabs.update` is an alternative. Safari may need a different path entirely.
- **Jira Server/DC** needs REST v2 and different auth. Probably a second source sharing a base, which is the first real test of the contract.
- **Permissions model.** The spike uses `optional_host_permissions: https://*/*` and `scripting.registerContentScripts` for user-added hosts. That is the right mechanism; it needs an uninstall path and Firefox verification.
- **Credential storage.** `storage.local` is fine for a spike only.
- **Jira identity without API.** Boards and some tenants block `/rest/api/3/myself` for content scripts under strict CSP or SSO; need a DOM fallback.
- **Template language.** `{{placeholder}}` substitution was enough. Conditionals (`{{#dueDate}}`) came up immediately when writing the default note.

## Mechanics worth keeping

- WXT + `createShadowRootUi` for the in-page panel: style isolation was free, React mounted in a shadow root with no leakage either way.
- Shared React components between content script, popup and options with one CSS file.
- Demo server as a fake tracker instance: made the whole thing testable without credentials, and doubles as the fixture for future Playwright tests.
