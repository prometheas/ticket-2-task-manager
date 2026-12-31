# M4 Cross-Browser Builds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One commit yields Chrome, Firefox (unsigned) and Safari (ad-hoc signed, no Developer ID) builds, CI proves it on every push and pull request, and a manual checklist says how to load and smoke each browser.

**Architecture:** The WXT manifest becomes a per-browser function (`buildManifest`) living in `utils/manifest.ts`; build scripts target `chrome`, `firefox` and `safari`. A shell script runs Apple's `safari-web-extension-packager` on the Safari output into a git-ignored `apps/safari` and, optionally, builds the app, ad-hoc signed (no Developer ID), with `xcodebuild`. A GitHub Actions workflow runs checks and the three builds on Linux and the Safari packaging on macOS. Docs and an ADR record the state.

**Tech Stack:** TypeScript strict, pnpm workspace, WXT 0.20.27, Vitest 5 + `wxt/testing/fake-browser`, Playwright 1.65.2 (Chromium channel), GitHub Actions with `cachix/install-nix-action`, nix dev shell (`nix develop -c <cmd>`), Xcode 27 (`safari-web-extension-packager`, `xcodebuild`).

**Spec:** `docs/superpowers/specs/2026-12-31-m4-cross-browser-design.md`

## Global Constraints

- No `chrome.*`; `browser.*` via `#imports`. Content script stays on the page half (AGENTS.md). No behaviour change in the extension beyond what a browser difference forces.
- Build output is never committed: `apps/extension/.output`, `.wxt` and the generated `apps/safari/` stay git-ignored.
- Targets: `wxt build` → `.output/chrome-mv3`; `wxt build -b firefox` → `.output/firefox-mv2`; `wxt build -b safari` → `.output/safari-mv2`. No `--mv3` for Firefox or Safari.
- Firefox manifest: `browser_specific_settings.gecko = { id: 'ticket-2-task-manager@prometheas.github.io', strict_min_version: '128.0', data_collection_permissions: { required: ['none'] } }`. Chrome and Safari manifests have no `browser_specific_settings`.
- Safari app name `Ticket to Task`, bundle identifier `io.github.prometheas.ticket2task`, macOS only, Swift.
- Toolchain stays nix only; Xcode is the one documented host requirement (macOS). The packager is invoked by path under `xcode-select -p` (works before the Xcode license is accepted); `xcodebuild` needs the license, so it is optional in the script.
- Every existing test and the e2e suite keep passing: `nix develop -c pnpm typecheck && nix develop -c pnpm test && nix develop -c pnpm e2e` from the worktree. Stop any running `pnpm demo` before `pnpm e2e`.
- Commits: conventional, body, footer `Refs: #13`, trailer `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.

## Review Focus

1. Options-page messages from Firefox (`moz-extension://<uuid>/options.html`) and Safari (`safari-web-extension://<uuid>/options.html`) must pass `isExtensionSender`, or every account edit fails with "Not allowed from this sender." Pinned in Task 1 (`messaging.test.ts`).
2. A Firefox build without a gecko id loses extension storage across temporary-add-on reloads and cannot be signed later. Pinned in Task 1 (`manifest.test.ts` asserts the id for `firefox` and its absence for `chrome` and `safari`).
3. Running the Safari script on a machine that has not accepted the Xcode license must still produce the Xcode project and stop with a message naming `sudo xcodebuild -license`, not a stack of Apple errors. Pinned in Task 2 (script behaviour; verified by running it on this host).
4. The `open-url` handoff (`location.assign('omnifocus:///add?...')`) shows an OS "open application" prompt in Firefox and Safari that no test can click through. Manual: checklist item in Task 4, marked as the step most likely to differ per browser.
5. Safari suspends the background between messages; a token set on the options page must still read "Set" after the page is reloaded. Manual: checklist item in Task 4.

---

### Task 1: Per-browser manifest and build scripts

**Files:**
- Modify: `apps/extension/utils/manifest.ts`
- Modify: `apps/extension/wxt.config.ts`
- Modify: `apps/extension/package.json` (scripts)
- Modify: `package.json` (root scripts)
- Test: `apps/extension/test/manifest.test.ts`, `apps/extension/test/messaging.test.ts`

**Interfaces:**
- Consumes: `manifestMatches`, `MATCHES` (existing, unchanged); `isExtensionSender(sender, extensionUrl)` (existing, unchanged).
- Produces: `export function buildManifest(env: { browser: string; manifestVersion: 2 | 3 }): UserManifest` in `utils/manifest.ts` (`UserManifest` imported as a type from `wxt`). Returns the current static manifest (`name`, `short_name`, `description`, `permissions: ['storage']`, `host_permissions: MATCHES`) and, when `env.browser === 'firefox'`, also `browser_specific_settings: { gecko: { id: 'ticket-2-task-manager@prometheas.github.io', strict_min_version: '128.0', data_collection_permissions: { required: ['none'] } } }`.
- Produces: scripts. Extension: `"build:firefox": "wxt build -b firefox"`, `"build:safari": "wxt build -b safari"`, `"build:all": "wxt build && wxt build -b firefox && wxt build -b safari"`. Root: `"build:firefox"`, `"build:safari"`, `"build:all"` each `pnpm --filter @t2tm/extension <same name>`.

- [ ] **Step 1: Write the failing tests**

In `test/manifest.test.ts`, add:

```ts
describe('buildManifest', () => {
  it('adds a gecko id and minimum version for firefox only', () => {
    const firefox = buildManifest({ browser: 'firefox', manifestVersion: 2 });
    expect(firefox.browser_specific_settings).toEqual({
      gecko: { id: 'ticket-2-task-manager@prometheas.github.io', strict_min_version: '128.0', data_collection_permissions: { required: ['none'] } },
    });
    expect(buildManifest({ browser: 'chrome', manifestVersion: 3 }).browser_specific_settings).toBeUndefined();
    expect(buildManifest({ browser: 'safari', manifestVersion: 2 }).browser_specific_settings).toBeUndefined();
  });

  it('shares name, permissions and host permissions across browsers', () => {
    for (const browser of ['chrome', 'firefox', 'safari']) {
      const m = buildManifest({ browser, manifestVersion: browser === 'chrome' ? 3 : 2 });
      expect(m.name).toBe('Ticket → Task');
      expect(m.permissions).toEqual(['storage']);
      expect(m.host_permissions).toEqual(MATCHES);
    }
  });
});
```

In `test/messaging.test.ts`, inside `describe('isExtensionSender')`, add:

```ts
it('accepts Firefox and Safari extension pages against their own base URL', () => {
  expect(isExtensionSender({ url: 'moz-extension://1f2e-3d4c/options.html' }, 'moz-extension://1f2e-3d4c/')).toBe(true);
  expect(isExtensionSender({ url: 'safari-web-extension://ABCD-1234/options.html' }, 'safari-web-extension://ABCD-1234/')).toBe(true);
  expect(isExtensionSender({ url: 'moz-extension://other/options.html' }, 'moz-extension://1f2e-3d4c/')).toBe(false);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `nix develop -c pnpm --filter @t2tm/extension exec vitest run test/manifest.test.ts test/messaging.test.ts`
Expected: FAIL, `buildManifest` is not exported. (The `isExtensionSender` cases may already pass; keep them, they pin Review Focus 1.)

- [ ] **Step 3: Implement `buildManifest` and switch `wxt.config.ts` to the function form**

In `utils/manifest.ts`, add `buildManifest` as specified in Interfaces. In `wxt.config.ts`, replace the static `manifest: {...}` with `manifest: ({ browser, manifestVersion }) => buildManifest({ browser, manifestVersion })`. Keep `modules: ['@wxt-dev/module-react']`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `nix develop -c pnpm --filter @t2tm/extension exec vitest run test/manifest.test.ts test/messaging.test.ts`
Expected: PASS.

- [ ] **Step 5: Add the build scripts and verify the three outputs**

Add the scripts listed in Interfaces to `apps/extension/package.json` and the root `package.json`.

Run: `nix develop -c pnpm build:all && ls apps/extension/.output`
Expected: `chrome-mv3  firefox-mv2  safari-mv2`.

Run: `grep -o '"browser_specific_settings":{[^}]*}}' apps/extension/.output/firefox-mv2/manifest.json; grep -c browser_specific_settings apps/extension/.output/chrome-mv3/manifest.json apps/extension/.output/safari-mv2/manifest.json`
Expected: the firefox line shows the gecko id and `"strict_min_version":"128.0"`; the counts for chrome and safari are `0`.

- [ ] **Step 6: Full checks and commit**

Run: `nix develop -c pnpm typecheck && nix develop -c pnpm test && nix develop -c pnpm e2e`
Expected: all pass (e2e 7 tests).

```bash
git add apps/extension/utils/manifest.ts apps/extension/wxt.config.ts apps/extension/package.json package.json apps/extension/test/manifest.test.ts apps/extension/test/messaging.test.ts
git commit -m "feat(extension): per-browser manifest and firefox/safari builds" -m "<body>" -m "Refs: #13" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 2: Safari packaging script

**Files:**
- Create: `scripts/safari-xcode.sh`
- Modify: `.gitignore` (add `apps/safari/`)
- Modify: `package.json` (root script `"safari:xcode": "bash scripts/safari-xcode.sh"`)

**Interfaces:**
- Consumes: `apps/extension/.output/safari-mv2` from Task 1's `build:safari`.
- Produces: `scripts/safari-xcode.sh [--xcodebuild]`, run from any cwd (it resolves the repo root from its own path). Generates `apps/safari/Ticket to Task/Ticket to Task.xcodeproj`. With `--xcodebuild`, produces `apps/safari/build/Build/Products/Debug/Ticket to Task.app`. Exit codes: `0` success; `1` when the Safari output folder is missing, when not on macOS, when no packager is found, or when `xcodebuild` fails (its license message is printed and the script adds one line: `If the output above mentions the Xcode license: sudo xcodebuild -license accept`).

- [ ] **Step 1: Write the script**

`#!/usr/bin/env bash`, `set -euo pipefail`. Behaviour:

1. `ROOT="$(cd "$(dirname "$0")/.." && pwd)"`; `SRC="$ROOT/apps/extension/.output/safari-mv2"`; `OUT="$ROOT/apps/safari"`.
2. If `uname` is not `Darwin`: print `Safari packaging needs macOS and Xcode.` and exit 1.
3. If `$SRC` is missing: print `Build the Safari target first: pnpm build:safari` and exit 1.
4. `DEV="$(xcode-select -p)"`; `PACKAGER="$DEV/usr/bin/safari-web-extension-packager"`; if not executable, try `$DEV/usr/bin/safari-web-extension-converter`; if neither: print `No Safari web extension packager under $DEV; install Xcode.` and exit 1. (Direct paths on purpose: `xcrun` refuses to run before the Xcode license is accepted, the packager itself does not.)
5. `mkdir -p "$OUT"`; run `"$PACKAGER" "$SRC" --project-location "$OUT" --app-name "Ticket to Task" --bundle-identifier io.github.prometheas.ticket2task --macos-only --swift --copy-resources --no-open --no-prompt --force`.
6. Print the project path.
7. If any argument is `--xcodebuild` (scan all of `"$@"`, so a `--` that pnpm forwards is harmless): run `"$DEV/usr/bin/xcodebuild" -project "$OUT/Ticket to Task/Ticket to Task.xcodeproj" -scheme "Ticket to Task" -configuration Debug -derivedDataPath "$OUT/build" CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO DEVELOPMENT_TEAM="" build`. If it fails, print `If the output above mentions the Xcode license: sudo xcodebuild -license accept` and exit 1. On success print the `.app` path.

Head comment: what the script does, that the project is generated and git-ignored, and that signing is out of scope until M8.

- [ ] **Step 2: Syntax check and run without the build step**

Run: `bash -n scripts/safari-xcode.sh && nix develop -c pnpm build:safari && bash scripts/safari-xcode.sh && ls "apps/safari/Ticket to Task"`
Expected: exit 0; listing shows `Ticket to Task.xcodeproj`, `Ticket to Task`, `Ticket to Task Extension`.

- [ ] **Step 3: Run with the build step on this host**

Run: `bash scripts/safari-xcode.sh --xcodebuild; echo "exit $?"`
Expected on this host (license not accepted): Apple's license message, then the script's `If the output above mentions the Xcode license: sudo xcodebuild -license accept`, `exit 1`. On a host with the license accepted: `exit 0` and the `.app` path. Record which you saw in the report.

- [ ] **Step 4: Ignore the output, add the root script, confirm git sees no generated files**

Add `apps/safari/` to `.gitignore` under the `# build` block. Add `"safari:xcode": "bash scripts/safari-xcode.sh"` to the root scripts. Check which form forwards the flag through pnpm, `nix develop -c pnpm safari:xcode --xcodebuild` or the same with ` -- ` before the flag, and record the working form in the report; Task 4 documents that form.

Run: `git status --porcelain`
Expected: only `.gitignore`, `package.json`, `scripts/safari-xcode.sh`.

- [ ] **Step 5: Commit**

```bash
git add scripts/safari-xcode.sh .gitignore package.json
git commit -m "build: generate the Safari Xcode project from the WXT output" -m "<body>" -m "Refs: #13" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

### Task 3: CI workflow

**Files:**
- Create: `.github/workflows/ci.yml`
- Modify: `flake.nix` (add `pkgs.actionlint` to `packages`, with a comment)

**Interfaces:**
- Consumes: root scripts `typecheck`, `test`, `e2e`, `build:all`, `build:safari`, `safari:xcode` (Tasks 1 and 2); `scripts/safari-xcode.sh --xcodebuild`.
- Produces: workflow `CI` with jobs `check` and `safari`; artifacts `chrome-mv3`, `firefox-mv2`, `safari-mv2`, `safari-app`.

- [ ] **Step 1: Add actionlint to the dev shell**

In `flake.nix` `packages`, add `pkgs.actionlint  # lints .github/workflows locally`.

Run: `nix develop -c actionlint --version`
Expected: a version line (1.7.x).

- [ ] **Step 2: Write the workflow**

`.github/workflows/ci.yml`:

- `name: CI`; `on: { push: { branches: [main] }, pull_request: {} }`; `concurrency: { group: ci-${{ github.ref }}, cancel-in-progress: true }`.
- Job `check`, `runs-on: ubuntu-latest`, `timeout-minutes: 30`:
  1. `actions/checkout@v4`
  2. `cachix/install-nix-action@v31` with `extra_nix_config: experimental-features = nix-command flakes`
  3. `actions/cache@v4` on `~/.local/share/pnpm/store` keyed `pnpm-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}`
  4. `nix develop -c pnpm install --frozen-lockfile`
  5. `nix develop -c pnpm typecheck`
  6. `nix develop -c pnpm test`
  7. `nix develop -c pnpm e2e`
  8. `nix develop -c pnpm build:all`
  9. three `actions/upload-artifact@v4` steps, names `chrome-mv3`, `firefox-mv2`, `safari-mv2`, paths `apps/extension/.output/<name>`.
- Job `safari`, `runs-on: macos-15`, `timeout-minutes: 45`:
  1. checkout; 2. install nix (same action); 3. `nix develop -c pnpm install --frozen-lockfile`; 4. `nix develop -c pnpm build:safari`; 5. `bash scripts/safari-xcode.sh --xcodebuild` (ad-hoc signed, no Developer ID); 6. `actions/upload-artifact@v4` name `safari-app`, path `apps/safari/build/Build/Products/Debug/Ticket to Task.app`.

- [ ] **Step 3: Lint**

Run: `nix develop -c actionlint`
Expected: no output, exit 0.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/ci.yml flake.nix
git commit -m "ci: check, build and package all three browsers" -m "<body>" -m "Refs: #13" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

The workflow cannot run before the branch is pushed; the controller verifies it on the pull request and routes any failure as a fix.

---

### Task 4: Docs, ADR 0009, smoke checklist, roadmap

**Files:**
- Create: `docs/adr/0009-build-targets-and-packaging.md`
- Create: `docs/SMOKE-CHECKLIST.md`
- Modify: `docs/adr/README.md`, `README.md`, `AGENTS.md`, `docs/ROADMAP.md`

**Interfaces:**
- Consumes: scripts and script names from Tasks 1 to 3; the artifact names; the gecko id and bundle identifier from Global Constraints.

- [ ] **Step 1: ADR 0009**

Same shape as `docs/adr/0008-credential-storage.md` (Status `Accepted, 2026-12-31`, Context, Decision, Consequences), under 40 lines. Decision bullets: WXT default targets (MV3 Chrome, MV2 Firefox and Safari); gecko id `ticket-2-task-manager@prometheas.github.io`, `strict_min_version` 128.0, `data_collection_permissions.required: ['none']` (AMO requires the declaration for new extensions since 2025-11-03; the extension sends nothing to its developer); Safari Xcode project generated by `scripts/safari-xcode.sh` into git-ignored `apps/safari`, never committed; no Developer ID or store signing until M8, Safari ad-hoc signed (user decision 2026-12-31, roadmap decision 7); CI builds all three and packages Safari on macOS. Consequences: unsigned Firefox builds load only as temporary add-ons (or in Developer Edition/Nightly with signatures off); the Safari app loads only with "Allow unsigned extensions", and only the locally built app is expected to load before M8 (the CI artifact proves the project compiles); the sources zip for AMO is not yet rebuildable (workspace packages). Add the line to `docs/adr/README.md`.

- [ ] **Step 2: Smoke checklist**

`docs/SMOKE-CHECKLIST.md`: one "Build" section (`nix develop -c pnpm build:all`; demo server `nix develop -c pnpm demo`, page `http://localhost:4173/browse/DEMO-42`), then one section per browser with load steps and the same numbered checks:

- Chrome: `chrome://extensions`, Developer mode, Load unpacked, `apps/extension/.output/chrome-mv3`.
- Firefox: `about:debugging#/runtime/this-firefox`, Load Temporary Add-on, pick `apps/extension/.output/firefox-mv2/manifest.json`. Note: temporary add-ons are removed when Firefox quits; storage persists because the manifest has a gecko id.
- Safari: `nix develop -c pnpm safari:xcode --xcodebuild` (the form Task 2 confirmed) (needs the Xcode license: `sudo xcodebuild -license accept`), open `apps/safari/build/Build/Products/Debug/Ticket to Task.app` once, then Safari > Settings > Developer (or Advanced > Show features for web developers) > Allow unsigned extensions, then enable the extension under Extensions and allow it on `localhost`.

Checks (identical list for each browser): 1 pill appears on DEMO-42; 2 panel opens with the ticket title and `full details`; 3 options page opens in a tab from the panel; 4 Add OmniFocus (URL scheme), send from the panel: the browser asks to open OmniFocus (Firefox and Safari show an OS prompt; this step is the one most likely to differ); 5 set an API token on the Jira account, reload the options page, it reads `Set`; 6 Forget the Jira account, confirm, the card disappears. Leave a results table (browser × check) to fill by hand, dated.

- [ ] **Step 3: README, AGENTS.md, ROADMAP**

- README Status: "M4 is implemented: Chrome, Firefox and Safari builds from one commit (Firefox unsigned, Safari ad-hoc signed with no Developer ID)." Replace the "Firefox and Safari builds." line under "Not there yet" with "Signed builds and store listings." In "Try it", keep the Chrome steps and add one short paragraph each for Firefox and Safari pointing at `docs/SMOKE-CHECKLIST.md` for the load steps, naming `pnpm build:all` and `pnpm safari:xcode`.
- AGENTS.md: Commands block gains `pnpm build:firefox`, `pnpm build:safari`, `pnpm build:all`, `pnpm safari:xcode` (with the `--xcodebuild` form Task 2 confirmed and the license requirement); remove the sentence saying `build:firefox`/`build:safari` are not present yet. Layout gains `.github/workflows/ci.yml`, `scripts/safari-xcode.sh`, `apps/safari/ (generated, ignored)`, `docs/SMOKE-CHECKLIST.md`. Toolchain: the Safari line names the packager, that the script calls it by path under `xcode-select -p`, and that `xcodebuild` needs the license. Add a short "CI" paragraph: what runs where, artifact names, and that `nix develop -c actionlint` lints the workflow.
- ROADMAP M4: rewrite the bullets to what shipped (per-browser manifest with gecko id; Safari project via `scripts/safari-xcode.sh`, ad-hoc signed (no Developer ID); CI on Linux plus macOS packaging; checklist in `docs/SMOKE-CHECKLIST.md`), deliverable line ending `(built 2026-12-31; hand smoke on Firefox and Safari pending)`. Move "AMO signing for self-distribution" and "Apple Developer account, code signing" into M8's first bullet. Decision 7: move from "Still open" to the settled list as `7. **No Developer ID or store signing until M8** (2026-12-31). Apple Developer program and AMO signing are decided at M8 alpha; M4 ships temporary add-ons and a Safari app that is ad-hoc signed (no Developer ID).` Renumber nothing else.

- [ ] **Step 4: Verify links and commit**

Run: `grep -n "SMOKE-CHECKLIST\|0009" README.md AGENTS.md docs/adr/README.md docs/ROADMAP.md | head; ls docs/SMOKE-CHECKLIST.md docs/adr/0009-build-targets-and-packaging.md`
Expected: each file references the new docs where the step says; both files exist.

```bash
git add docs/adr/0009-build-targets-and-packaging.md docs/adr/README.md docs/SMOKE-CHECKLIST.md README.md AGENTS.md docs/ROADMAP.md
git commit -m "docs: cross-browser builds, smoke checklist, ADR 0009" -m "<body>" -m "Refs: #13" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```
