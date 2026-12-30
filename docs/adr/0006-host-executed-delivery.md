# ADR 0006: The host opens delivery URLs

## Status

Accepted, 2026-12-30

## Context

Some task apps are reached through an API, others through a URL scheme or a mail address. Opening a
URL needs browser access, and its success cannot be observed. One app can offer several channels.

## Decision

Sinks never open URLs. `send` returns a `SendResult`, and `open-url` asks the host to open it.
`delivery(account)` returns `api`, `url-scheme` or `mail` for that account. `deliver` accepts
`created` only from `api` delivery and `open-url` only from the other two, and reports anything
else as a contract violation. An `error` result is allowed from any delivery.

## Consequences

Sinks stay free of browser code and can be tested with a `fetch` stub.
The host, from M2, has to execute `open-url` and say that delivery cannot be confirmed.
OmniFocus can be one sink with URL scheme or Mail Drop chosen per account.
If `send` throws, `deliver` returns a retryable error instead of rejecting.
