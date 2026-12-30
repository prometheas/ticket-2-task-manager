# ADR 0007: Page half executes open-url

## Status

Accepted, 2026-12-30

## Context

ADR 0006 says the host executes `open-url`. In the extension the background cannot reliably
navigate a tab to a custom scheme such as `omnifocus:` without the `tabs` permission. The content
script can, with `location.assign`. The spike proved this path for `omnifocus:///add`, and it
works for `mailto:`.

## Decision

The content script calls `location.assign(result.url)` on an `open-url` result. The background
returns the `SendResult` untouched. The panel says delivery cannot be confirmed for `url-scheme`,
and that the message still has to be sent for `mail`.

`TaskSink.delivery(account)` may be called from any extension context: it is pure, and the
contract kit keeps it off the network. `send` and `verify` run only in the background.

## Consequences

The extension needs no `tabs` permission.
Sends started from a popup or a command (M3) will need a tab message or `tabs.update`.
The content script's navigation watcher ignores non-http(s) targets, so the handoff does not tear
down the panel.
