# ADR 0005: Account identity and credential references

## Status

Accepted, 2026-12-30

## Context

People use several instances of one tracker, and sometimes two logins on one host. Adding a second
account must not require a schema change. Tokens should not travel with account records.

## Decision

A tracker account is unique by `trackerAccountKey`: source id, instance host and the identity's
external id, empty when no identity is known. Each `secret` field has its own `CredentialRef`,
an opaque string kept in `credentials` under the field key. `settings` holds only other fields.
`CredentialStore` resolves references; core ships `MemoryCredentialStore` for tests.
Provider code reads a token only through `ctx.credential(fieldKey)`.

## Consequences

Two logins on one Jira host are two accounts, and a host with no identity yet is one.
Storage built on core has to enforce the key; core has no storage of its own.
The persistent credential store landed in M3; see ADR 0008.
`sinkContract` fails a sink whose fixture accounts keep a secret in `settings`.
The kit does not check tracker account settings; only `sinkContract` has account fixtures.
