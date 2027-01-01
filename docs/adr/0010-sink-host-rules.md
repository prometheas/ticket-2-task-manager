# ADR 0010: Sinks declare the origins they call

## Status

Accepted, 2026-12-31

## Context

An api sink calls its server with `fetch` from the background. When the server sends no CORS
headers, the call needs a host permission for that origin. Host permissions came from source hosts,
which also decide where the content script runs, and the content script must not run on a task
app's origins.

## Decision

`TaskSink` has an optional `hosts` list of the origins it fetches. `Registry.permissionRules()`
returns source hosts followed by sink hosts, without duplicates, and feeds the manifest's
`host_permissions`. `Registry.hostRules()` still returns source hosts only and feeds the
content-script matches.

## Consequences

A sink with a new origin adds a host permission without injecting the content script there.
Sinks that use a URL scheme or mail declare no hosts.
Adding an origin to `hosts` changes what the browser asks the user to grant.
