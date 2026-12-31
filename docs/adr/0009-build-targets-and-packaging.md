# ADR 0009: Build targets and packaging

## Status

Accepted, 2026-12-31

## Context

M4 (issue 13, the cross-browser milestone) needs Chrome, Firefox and Safari builds from one
commit. Safari needs an Xcode project and app around the extension, which only Apple's tools on
macOS can make. No Apple Developer account or AMO signing is in place yet.

## Decision

- Use WXT's default targets: Manifest V3 for Chrome, Manifest V2 for Firefox and Safari.
- The Firefox manifest sets gecko id `ticket-2-task-manager@prometheas.github.io`,
  `strict_min_version` 128.0 and `data_collection_permissions.required: ['none']`. AMO requires
  that declaration for new extensions since 2025-11-03; the extension sends nothing to its
  developer.
- `scripts/safari-xcode.sh` generates the Safari Xcode project into the git-ignored `apps/safari`.
  It is never committed.
- No Developer ID or store signing until M8 (user decision 2026-12-31, roadmap decision 7). The
  Safari app is ad-hoc signed (no Developer ID), which embeds its sandbox entitlements; the
  Firefox build is unsigned.
- CI builds all three targets and packages the Safari app on macOS.

## Consequences

The unsigned Firefox build loads only as a temporary add-on (or in Developer Edition or Nightly
with signature checks off). The CI `safari-app` artifact proves that the Safari project compiles;
a downloaded app is quarantined and is not expected to load in Safari until M8. Local smoke
testing uses the app built on the tester's own machine, with "Allow unsigned extensions". The
packager's app bundle identifier varies by Xcode version (Xcode 27 derives it from the app name,
Xcode 16 honours `--bundle-identifier`), and Xcode rejects an extension whose id is not prefixed
by its app's, so the script pins the app id to `io.github.prometheas.ticket2task` after
generation; the final App ID is registered at M8. The sources zip that AMO reviewers would need is not yet
rebuildable, because it leaves out the workspace packages.
