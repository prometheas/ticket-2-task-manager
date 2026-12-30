# ADR 0004: A tiny Mustache-shaped template language

## Status

Accepted, 2026-12-30

## Context

Users need to control how a ticket becomes a task title, note and tags. The default note already
needs conditional lines, for example a status line only when there is a status. Templates are user
data, and the output is plain text.

## Decision

The language has `{{var}}`, `{{#var}}...{{/var}}` for a non-empty variable and
`{{^var}}...{{/var}}` for an empty one. There are no loops, helpers or HTML escaping.
Core implements it as `parse` and `render`, with variables from `ticketVars` and their help text in
`PLACEHOLDERS`. An unknown variable renders as empty. `render` also collapses runs of blank lines
and trims the result. `parse` throws `TemplateError` with an offset for unbalanced sections.

## Consequences

Core keeps zero runtime dependencies and templates cannot execute code.
A misspelled variable name produces no error.
Anything that needs a list or a transformation has to be added as a new variable.
