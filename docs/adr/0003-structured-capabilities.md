# ADR 0003: Structured sink capabilities

## Status

Accepted, 2026-12-30

## Context

Task apps differ in more than whether they support a field. Some have a URL field and others only
a note; some take a list of tags and others one. With boolean flags the UI would have to guess the
shape of each value, or special-case a sink by id.

## Decision

`SinkCapabilities` describes the shape of each field: `note` with an optional `maxLength`, `url` as
`field` or `in-note`, `dueDate` with `time`, `tags` as `list` or `single`, `project` as
`free-text` or `pick`, `flag`, and `priority` with 3 or 4 levels. Most can also be `false`.
`deliver` applies `shapeDraft` before `send`, stripping or folding what the sink did not declare.

## Consequences

The UI shapes its forms from data and sinks receive only what they declared.
Hosts must call `deliver` and never `TaskSink.send`, or shaping is skipped.
Mapping the three draft priority levels onto a sink's own scale is left to the sink.
A new kind of difference between task apps means changing the capability type and `shapeDraft`.
