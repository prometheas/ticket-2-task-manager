# ADR 0007: Page half executes open-url

## Status

Accepted, 2026-12-30

## Context

ADR 0006 says the host executes `open-url`. In the extension, the content script is already on
the page where the user clicked and can hand off with `location.assign`, the path the spike proved
for `omnifocus:///add`. Background navigation to custom schemes with `tabs.update` is untested
here.

## Decision

The content script calls `location.assign(result.url)` on an `open-url` result. The background
returns the `SendResult` untouched. The panel says delivery cannot be confirmed for `url-scheme`,
and that the message still has to be sent for `mail`.

`TaskSink.delivery(account)` may be called from any extension context: it is pure, and the
contract kit keeps it off the network. `send` and `verify` run only in the background.

## Consequences

Sends started from a popup or a command (M3) will need a tab message or `tabs.update`, the
untested alternative listed in `docs/SPIKE-NOTES.md`.
The content script's navigation watcher ignores non-http(s) targets, so the handoff does not tear
down the panel.
