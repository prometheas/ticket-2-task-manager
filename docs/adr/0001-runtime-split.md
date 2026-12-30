# ADR 0001: Split sources by runtime

## Status

Accepted, 2026-12-30

## Context

A content script has far less access than the background, and Safari suspends the background often.
The spike passed providers one context with `fetch` and an optional `document`. That hid the split
and produced a button that did nothing. Running all provider code in the background and reading the
DOM with `scripting.executeScript` was also considered; it adds a round trip and puts Safari at risk.

## Decision

A `TicketSource` has two halves. `TicketSource.page` (`SourcePage`) runs in the tab: `detect` and
`readPage` are synchronous and receive no context object. `TicketSource.connector`
(`SourceConnector`) runs in the background: `fetchTicket` and the optional `identify` get a
`ConnectorContext` with `fetch`, credential access and the account. Sinks run in the background only.

## Consequences

The page half can answer without a background round trip, so the UI appears at once on Safari.
Provider authors have to learn one more concept and write two halves.
`sourceContract` runs `detect`, `readPage` and `fetchTicket` with browser globals set to throw.
The engine has to combine the two halves' results, which ADR 0002 covers.
