# Origin Stamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every reminder the extension creates over CalDAV carries the ticket it came from and when that ticket was read, so a later milestone can find and check them.

**Architecture:** `TaskDraft` gains an optional `origin` filled by `buildDraft` from the `Ticket`; the VTODO serialiser writes it as four `X-T2TM-` properties; the iCloud probe script joins the repo with a stamped round trip. No behaviour changes for the Shortcut channel or other sinks.

**Tech Stack:** TypeScript 7, Vitest 5, Playwright 1.65 against `scripts/demo-server.mjs`, bash + curl for the probe. Run everything as `nix develop -c <cmd>` from the worktree.

**Spec:** `docs/superpowers/specs/2026-12-31-m5-second-providers-design.md`, section "Addendum, 2027-01-01: origin stamp on delivered reminders".

## Global Constraints

- Property names exactly `X-T2TM-SOURCE`, `X-T2TM-INSTANCE`, `X-T2TM-TICKET`, `X-T2TM-SYNCED`, in that order, directly after `DTSTAMP`, only when `draft.origin` is set.
- `X-T2TM-SYNCED` is `origin.fetchedAt` rendered like `DTSTAMP` (`YYYYMMDDTHHMMSSZ`). The other three are TEXT values passed through `escapeText`.
- UID stays `t2tm-<crypto.randomUUID()>`. The Shortcut payload and recipe do not change.
- Sync is alert-only; nothing in this plan updates, completes or deletes a reminder, and nothing writes to a tracker. The probe script deletes only the VTODO it created, and writes nothing without an explicit `y`.
- Secrets: the probe reads the password with `read -s`, never echoes it, never puts it in a URL or a file.
- Purity: `packages/providers` code must not touch `PURITY_GLOBALS` (`fetch` only through `ctx.fetch`).
- Commits: conventional, body, footer `Refs: #17`. Lint (`pnpm lint`), typecheck and tests green before each commit.

## Review Focus

1. A draft edited in the panel (title, tags) still carries `origin` to the sink. Pinned by the `shapeDraft` test in Task 1 and by the e2e assertion in Task 1 (the panel sends what the editor holds).
2. A ticket key with a comma or semicolon (`owner/repo#7` has neither, but Jira keys never do either; a future source might) is escaped, so the line stays one property. Pinned by the `vtodo` escaping test in Task 1.
3. A draft without an origin (template preview, hand-built draft in tests) produces no `X-T2TM-` lines. Pinned by the `vtodo` "without origin" test in Task 1.
4. The probe must not leave the test VTODO behind when the GET fails. Task 2 deletes in a trap-free but explicit sequence: PUT, GET, report, DELETE, and says the href if DELETE fails so the user can remove it by hand.
5. `fetchedAt` with fractional seconds (`2026-12-31T12:00:00.123Z`) renders without the fraction. Pinned by the `vtodo` origin test in Task 1.

---

### Task 1: origin on the draft, stamp in the VTODO

**Files:**
- Modify: `packages/core/src/domain/task.ts`, `packages/core/src/index.ts`, `packages/core/src/engine/draft.ts`
- Modify: `packages/providers/src/sinks/vtodo.ts`
- Test: `packages/core/test/engine/draft.test.ts`, `packages/core/test/engine/deliver.test.ts`, `packages/core/test/exports.test.ts` (if it enumerates exported types), `packages/providers/test/vtodo.test.ts`, `packages/providers/test/apple-reminders.test.ts`, `apps/extension/e2e/matrix.spec.ts`

**Interfaces:**
- Produces: `export interface TaskOrigin { source: string; instance: string; key: string; fetchedAt: string }` and `TaskDraft.origin?: TaskOrigin`, exported from `@t2tm/core` next to `TaskDraft`.

- [ ] **Step 1: Failing core tests**

In `packages/core/test/engine/draft.test.ts`, using the file's `ticket()`, `tracker()`, `sink()` helpers and `DEFAULT_TEMPLATE`:

```ts
it('carries the ticket as the draft origin', () => {
  const draft = buildDraft(ticket({ fetchedAt: '2026-03-04T05:06:07Z' }), tracker(), sink(), DEFAULT_TEMPLATE, NOW);
  expect(draft.origin).toEqual({
    source: 'jira',
    instance: 'example.atlassian.net',
    key: 'ABC-123',
    fetchedAt: '2026-03-04T05:06:07Z',
  });
});
```

In `packages/core/test/engine/deliver.test.ts`, next to the existing `shapeDraft` tests, with a capabilities object that disables note, url, dueDate, tags, project, flag and priority:

```ts
it('keeps the origin when it strips everything else', () => {
  const origin = { source: 'jira', instance: 'x.test', key: 'A-1', fetchedAt: '2026-01-01T00:00:00Z' };
  const shaped = shapeDraft({ ...bare, origin }, stripAll);
  expect(shaped.origin).toEqual(origin);
});
```

(Name the draft and capabilities fixtures as the file already does; add them if absent.)

- [ ] **Step 2: Run, expect failure**

Run: `nix develop -c pnpm --filter @t2tm/core test -- engine`
Expected: FAIL, `origin` is undefined / type error.

- [ ] **Step 3: Implement core**

`packages/core/src/domain/task.ts`: add `TaskOrigin` (doc comment: "The ticket a draft was built from. `fetchedAt` is the tracker state the task reflects.") and `origin?: TaskOrigin` on `TaskDraft`. Export the type from `packages/core/src/index.ts` beside `TaskDraft`. In `buildDraft`, set `origin: { source: ticket.source, instance: ticket.instance, key: ticket.key, fetchedAt: ticket.fetchedAt }`. `shapeDraft` already spreads; confirm no code path builds a fresh draft object without it (grep `TaskDraft = {` in `apps/extension`).

- [ ] **Step 4: Run core tests, expect pass**

Run: `nix develop -c pnpm --filter @t2tm/core test`
Expected: PASS (183 + 2).

- [ ] **Step 5: Failing provider tests**

`packages/providers/test/vtodo.test.ts`: extend the shared `draft` fixture with
`origin: { source: 'jira', instance: 'x.test', key: 'ABC-123', fetchedAt: '2026-12-31T11:59:58.123Z' }`
and update `'serialises every field'` to expect, after `DTSTAMP:20261231T120000Z`:

```
'X-T2TM-SOURCE:jira',
'X-T2TM-INSTANCE:x.test',
'X-T2TM-TICKET:ABC-123',
'X-T2TM-SYNCED:20261231T115958Z',
```

Add:

```ts
it('escapes the origin like any text', () => {
  const out = vtodo({ ...draft, origin: { ...draft.origin!, key: 'a;b,c' } }, meta);
  expect(out).toContain('X-T2TM-TICKET:a\\;b\\,c\r\n');
});
it('writes no stamp without an origin', () => {
  const { origin: _, ...plain } = draft;
  expect(vtodo(plain, meta)).not.toContain('X-T2TM-');
});
```

Check `'leaves out what the draft does not have'` still holds (its draft has no origin).

`packages/providers/test/apple-reminders.test.ts`: give the shared `draft` fixture an origin
(`{ source: 'jira', instance: 'x.test', key: 'ABC-123', fetchedAt: '2026-12-31T11:59:58Z' }`) and, in `'puts the item in the list the draft names'`, assert the PUT body contains `X-T2TM-TICKET:ABC-123\r\n`.

- [ ] **Step 6: Run, expect failure**

Run: `nix develop -c pnpm --filter @t2tm/providers test -- vtodo apple-reminders`
Expected: FAIL on the new expectations.

- [ ] **Step 7: Implement the stamp in `vtodo()`**

In `packages/providers/src/sinks/vtodo.ts`, after the `DTSTAMP` line:

```ts
...(draft.origin ? stamp(draft.origin) : []),
```

with `function stamp(origin: TaskOrigin): string[]` returning the four lines (TEXT via `escapeText`, `X-T2TM-SYNCED` via `utcStamp(new Date(origin.fetchedAt))`). Import `TaskOrigin` from `@t2tm/core`. Comment: "Ours, for the M6 scan: which ticket, and the tracker state it reflects."

- [ ] **Step 8: Run provider tests, typecheck, lint**

Run: `nix develop -c pnpm --filter @t2tm/providers test && nix develop -c pnpm typecheck && nix develop -c pnpm lint`
Expected: PASS (188 + 2), clean.

- [ ] **Step 9: e2e assertions**

In `apps/extension/e2e/matrix.spec.ts`, add to the GitHub test:
`expect(stored[0]).toContain('X-T2TM-SOURCE:github\r\n'); expect(stored[0]).toContain('X-T2TM-TICKET:octo/demo#7\r\n');`
and to the Jira test:
`expect(stored[1]).toContain('X-T2TM-SOURCE:jira\r\n'); expect(stored[1]).toContain('X-T2TM-TICKET:DEMO-42\r\n');`

Run: `nix develop -c pnpm --filter extension e2e` (or the repo's e2e script; see `apps/extension/package.json`).
Expected: 12/12 PASS.

- [ ] **Step 10: Commit**

```bash
git add packages/core packages/providers apps/extension/e2e
git commit -m "feat(core,providers): stamp delivered reminders with their ticket" -m "..." 
```

Body: what the stamp is, why alert-only sync needs it, that the Shortcut channel is unchanged. Footer `Refs: #17`.

---

### Task 2: probe script in the repo, ADR and docs

**Files:**
- Create: `scripts/icloud-caldav-probe.sh` (executable), `docs/adr/0011-origin-stamp.md`
- Modify: `docs/adr/README.md`, `docs/PROVIDERS.md`, `docs/ROADMAP.md`, `README.md`, `AGENTS.md` (layout, if it lists `scripts/`)

**Interfaces:**
- Consumes: the property names and order from Task 1.

- [ ] **Step 1: Probe script**

Start from the existing user-run probe (its text is in the task brief's appendix, copied from the session scratchpad): principal, calendar home, VTODO-capable collections with counts. Then add, after the listing:

```
Round trip: PUT one stamped test reminder into "<first list name>", read it back, delete it. Proceed? [y/N]
```

On `y`: build `UID=t2tm-probe-$(date +%s)`; body = a VTODO with `SUMMARY:ticket-2-task-manager probe (safe to delete)`, `DTSTAMP`, `X-T2TM-SOURCE:probe`, `X-T2TM-INSTANCE:localhost`, `X-T2TM-TICKET:PROBE-1`, `X-T2TM-SYNCED:<now>`, `STATUS:NEEDS-ACTION`, CRLF line ends. `curl -sS -o /dev/null -w '%{http_code}' -u "$AUTH" -X PUT -H 'If-None-Match: *' -H 'Content-Type: text/calendar; charset=utf-8' --data-binary "$BODY" "$HREF$UID.ics"`; print the status. GET the same URL; print `stamp kept: yes` when all four `X-T2TM-` names appear in the response (unfold first: `sed -e ':a' -e 'N' -e '$!ba' -e 's/\r\n //g'`), else list the missing names. DELETE it; on a non-2xx status print the full href and tell the user to remove "ticket-2-task-manager probe" from Reminders by hand. Any other answer than `y`: print `Skipped the round trip.` and exit 0.

The script never prints `$PW`, never passes it on the command line except through `-u "$AUTH"` (same as today), and `set -euo pipefail` stays. Header comment explains what it does, that it is user-run, and what it writes.

Verify: `bash -n scripts/icloud-caldav-probe.sh` and `shellcheck` if available in the dev shell (`nix develop -c shellcheck ...`; skip with a note if absent).

- [ ] **Step 2: ADR 0011**

`docs/adr/0011-origin-stamp.md`, same shape as ADR 0010. Status: Accepted, 2027-01-01. Context: reminders had no link back to their ticket beyond the URL; the user wants change alerts. Decision: `TaskDraft.origin`, the four `X-T2TM-` properties, UID stays random, **sync is alert-only: it never changes a reminder and never writes to the tracker**. Consequences: the M6 scan can find managed reminders and compare `X-T2TM-SYNCED` with the tracker's updated time; the Shortcut channel is not scannable; a user who edits the reminder keeps the stamp unless they delete it. Add to `docs/adr/README.md`.

- [ ] **Step 3: Docs**

- `docs/PROVIDERS.md`, in the sink section (near `send`): one paragraph, "Drafts built from a ticket carry `origin`; a sink with free-form metadata stores it so the M6 scan can find the task again. Reminders over CalDAV writes it as `X-T2TM-` properties (ADR 0011). URL-scheme sinks have nowhere to put it."
- `docs/ROADMAP.md`: M5 bullet "CalDAV reminders carry an origin stamp (ADR 0011) for the M6 sync scan."; M6 bullet "Ticket sync, alert-only: scan stamped reminders, ask the tracker what changed (status, comments, edits), tell the user; never rewrites a reminder or the tracker. Needs the real iCloud round trip first (`scripts/icloud-caldav-probe.sh`)."; Decisions: add `10. **Sync is alert-only** (2027-01-01). Reminders are never completed, rewritten or deleted by sync; the tracker is never written.` to the settled list.
- `README.md`: next to the CalDAV caveat, one line pointing at `scripts/icloud-caldav-probe.sh` and what it writes.
- `AGENTS.md` layout: add `scripts/icloud-caldav-probe.sh` if the layout lists scripts.

- [ ] **Step 4: Verify and commit**

Run: `nix develop -c pnpm lint` (covers markdown if configured) and `bash -n scripts/icloud-caldav-probe.sh`.

```bash
git add scripts/icloud-caldav-probe.sh docs README.md AGENTS.md
git commit -m "docs: record the origin stamp and ship the iCloud probe" -m "..."
```

Footer `Refs: #17`.
