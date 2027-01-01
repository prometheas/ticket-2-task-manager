# AGENTS.md

Operating manual for anyone (human or coding agent) working in this repo.
Keep it current: when you change how the project is built, run, tested, or
laid out, change this file in the same commit.

## What this is

ticket-2-task-manager is a cross-browser (Chrome, Firefox, Safari) extension
that turns a ticket page (Jira, GitHub Issues, ...) into a task in a personal
task app (OmniFocus, Things, Todoist, ...). Successor to the author's
jira-2-omnifocus Chrome extension. Pre-release; see `docs/ROADMAP.md` for the
milestone sequence and `docs/SPIKE-NOTES.md` for what the UX spike taught.

Design rules that outrank convenience:

- Provider-neutral contracts. UI and engine code talk to `TicketSource` and
  `TaskSink` from `packages/core`; nothing outside `packages/providers` may
  name a specific tracker or task app.
- The page half (content script) uses only `runtime` messaging/URL helpers,
  `storage` and `i18n`; `send` and `verify` run only in the background, through
  the `defineHandler` handler over core's `Msg` union. Pure calls such as
  `delivery(account)` may run anywhere.
- Secrets are set or cleared only through `account:secret` (and deleted by
  `account:remove`); account lists and credentials are written only in the
  background, serialized by its lock. The options page sends
  `account:upsert` / `account:secret` / `account:remove` / `account:ensure`.
- Many accounts per tracker. A tracker account is keyed by (source id,
  instance host, identity external id). Never assume one Jira or one GitHub.
- Cross-browser from the start. Use WXT's `browser` API, not `chrome.*`.
  Anything Chrome-only needs a documented fallback for Firefox and Safari.
- Providers must pass `sourceContract`/`sinkContract` from
  `@t2tm/core/testing`; a provider without a passing contract suite does not
  merge.

## Toolchain: nix only

System-level dependencies live in `flake.nix` and nowhere else. Do not assume
`node`, `pnpm`, or `gh` are on the host PATH; they usually are not.

- Enter the shell: `nix develop` (or `direnv allow` once, then automatic).
- One-off command: `nix develop -c pnpm typecheck`.
- Adding a system dependency (a CLI, a runtime, a browser for tests): add it
  to `packages` in `flake.nix`, run `nix flake lock` if inputs changed, verify
  with `nix develop -c <tool> --version`, and document why here or in a
  comment in the flake. Never suggest Homebrew, `npm i -g`, or `npx` for
  tools; `npx` is not available outside the shell.
- Project (npm) dependencies go in the relevant `package.json` via
  `pnpm add`, never in the flake.
- The pnpm version is pinned by `packageManager` in the root `package.json`;
  nixpkgs' pnpm self-switches to it. Bump both together only on purpose.
- pnpm 12 reads its settings from `pnpm-workspace.yaml` (`autoInstallPeers`,
  `allowBuilds`, ...), not from `package.json#pnpm` or `.npmrc`; there is no
  `.npmrc`.
- Dependency policy: stay on current majors (as of 2026-12-31: Node 26, pnpm 12,
  TypeScript 7, WXT 0.21, Vite 8, Vitest 5, React 19). Check with
  `pnpm outdated -r`; upgrade with `pnpm update -r --latest '!@playwright/test'`.
  `@playwright/test` is pinned to the nixpkgs `playwright-driver` version and
  moves only when the flake's nixpkgs does. WXT 0.21 treats `vite` and
  `typescript` as peer dependencies, so the extension declares them itself.
- Playwright: the shell exports `PLAYWRIGHT_BROWSERS_PATH` pointing at
  nix-provided browsers and `PLAYWRIGHT_NIX_VERSION`. When adding the npm
  `playwright` package, pin it to that version or the browsers will not match.
- Safari packaging needs Xcode (`safari-web-extension-packager`), which nix
  cannot provide. Treat it as a documented host requirement, macOS only.
  `scripts/safari-xcode.sh` calls the packager (or `safari-web-extension-converter`
  on older Xcodes) by path under `xcode-select -p`, because `xcrun` refuses to run before the Xcode license is accepted;
  `xcodebuild` itself needs the license (`sudo xcodebuild -license accept`).

## Layout

```
flake.nix, .envrc         system toolchain (see above)
pnpm-workspace.yaml       workspaces: packages/*, apps/*; pnpm settings
packages/core             domain, contracts, template engine, registry, engine;
                          testing/ is the contract kit, exported as @t2tm/core/testing
packages/providers        sources: jira, github; sinks: omnifocus, apple-reminders
apps/extension            the WXT browser extension
  entrypoints/            background.ts, ticket.content/ (pill, panel), options/
  entrypoints/options/accounts/  account cards, add forms, default fields
  utils/                  handlers, account-handlers, messaging, storage, credentials, lock, manifest
  components/             shared React components (panel, options); SecretField
  hooks/                  React hooks shared by the panel and options page
  assets/                 shared stylesheet
  test/                   Vitest unit tests
  e2e/                    Playwright smoke, accounts and provider-matrix tests (fixtures.ts loads the build)
  playwright.config.ts    e2e setup; starts the demo server
scripts/demo-server.mjs   fake providers on http://localhost:4173; routes to scripts/demo/
scripts/demo/             jira, github and caldav fakes; respond.mjs is what they share
scripts/icloud-caldav-probe.sh  user-run: what iCloud CalDAV shows, and whether it keeps the stamp
scripts/safari-xcode.sh   Safari build -> Xcode project (and ad-hoc signed app)
apps/safari/              generated by that script, ignored
.github/workflows/ci.yml  CI (see below)
demo/                     the Jira and GitHub pages the demo server serves
docs/adr                  architecture decision records
docs/PROVIDERS.md         how to add a tracker or task app
docs/SMOKE-CHECKLIST.md   hand smoke test per browser
docs/superpowers          specs and plans
```

Build output (`apps/extension/.output`, `.wxt`) is generated and ignored.
Never commit it.

## Commands (inside the shell)

```
pnpm install              once per worktree
pnpm typecheck            all workspaces; must pass before commit
pnpm test                 all workspaces; Vitest
pnpm dev                  WXT dev mode for the extension (Chrome)
pnpm build                Chrome MV3 -> apps/extension/.output/chrome-mv3
pnpm build:firefox        Firefox MV2 -> apps/extension/.output/firefox-mv2
pnpm build:safari         Safari MV2 -> apps/extension/.output/safari-mv2
pnpm build:all            chrome, firefox and safari in sequence
pnpm safari:xcode         Xcode project in apps/safari/ (run build:safari first)
pnpm zip                  zip of the Chrome build
pnpm demo                 fake providers for testing; stays up until killed
pnpm e2e                  builds, then runs the Playwright smoke, accounts and provider-matrix tests
```

`pnpm e2e` needs port 4173 free because it starts its own demo server, so stop
`pnpm demo` before running it.

`nix develop -c pnpm safari:xcode --xcodebuild` also builds the app, ad-hoc
signed (no Developer ID), into `apps/safari/build/Build/Products/Debug/Ticket to Task.app`; that needs
the Xcode license accepted (`sudo xcodebuild -license accept`).

Load an unpacked Chrome build from `apps/extension/.output/chrome-mv3`; load
steps for all three browsers are in `docs/SMOKE-CHECKLIST.md`. Headless smoke
tests must use Playwright's own Chromium; branded Chrome refuses
`--load-extension`.

## CI

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests. Job
`check` (Linux) installs, typechecks, tests, runs the e2e suite and
`build:all`, then uploads the `chrome-mv3`, `firefox-mv2` and `safari-mv2`
artifacts. Job `safari` (macOS 15) runs `build:safari` and
`scripts/safari-xcode.sh --xcodebuild`, then uploads the `safari-app` artifact
(a zip of the app,
ad-hoc signed with no Developer ID). Lint the workflow with `nix develop -c actionlint`.

## Git workflow

The repo is cloned bare with one worktree per branch, as siblings of `.bare`.

- Every change starts from `origin/main` on a branch named after a work item,
  in a worktree named `<issue-number>-<slug>`:
  `git worktree add ../<n>-<slug> -b <type>/<n>-<slug> origin/main`.
- Conventional commits. Subject under 72 chars, a body with the key details,
  a footer with `Refs: #<n>` or `Closes: #<n>`. No agent attribution lines
  beyond what the operator's tooling requires.
- Pull requests are squash-merged; the squash title should carry the PR
  number.
- When citing an issue or PR anywhere, say what it is, never a bare number.
- Do not push or open PRs unless asked.

## Maintaining this file and the docs

- `AGENTS.md`: commands, layout, toolchain, workflow. Update in the same
  commit as the change it describes.
- `README.md`: user-facing status, features, load instructions. Keep its
  toolchain section consistent with `flake.nix`.
- `docs/PROVIDERS.md`: the provider authoring guide. Update it in the same
  commit as a change to a provider contract or the contract kit.
- `docs/ROADMAP.md`: milestones and open decisions. Record a decision when it
  is made; do not leave the roadmap describing a path that was abandoned.
- `docs/SPIKE-NOTES.md`: findings from throwaway work that feed real design.
  Append, do not rewrite history.
- `CLAUDE.md` only imports this file. Put instructions here, not there.
