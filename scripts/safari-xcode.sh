#!/usr/bin/env bash
# Turn the WXT Safari build into an Xcode project with Apple's packager, and
# with --xcodebuild also build the app ad-hoc signed, no Developer ID. The project
# is generated into apps/safari/ (git-ignored). Developer ID signing waits for M8.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/apps/extension/.output/safari-mv2"
OUT="$ROOT/apps/safari"
APP="Ticket to Task"

if [[ "$(uname)" != "Darwin" ]]; then
  echo "Safari packaging needs macOS and Xcode."
  exit 1
fi

if [[ ! -d "$SRC" ]]; then
  echo "Build the Safari target first: pnpm build:safari"
  exit 1
fi

# The nix dev shell (where pnpm lives) points DEVELOPER_DIR at its own SDK and
# exports CC, LD, SDKROOT and more, which xcodebuild takes as build settings.
# Drop the nix DEVELOPER_DIR and run Apple's tools in a clean environment.
if [[ "${DEVELOPER_DIR:-}" == /nix/store/* ]]; then
  unset DEVELOPER_DIR
fi
DEV="$(/usr/bin/xcode-select -p)"
CLEAN=(env -i HOME="$HOME" PATH=/usr/bin:/bin:/usr/sbin:/sbin DEVELOPER_DIR="$DEV")

# Direct paths on purpose: xcrun refuses to run before the Xcode license is
# accepted, the packager itself does not.
PACKAGER="$DEV/usr/bin/safari-web-extension-packager"
if [[ ! -x "$PACKAGER" ]]; then
  PACKAGER="$DEV/usr/bin/safari-web-extension-converter"
fi
if [[ ! -x "$PACKAGER" ]]; then
  echo "No Safari web extension packager under $DEV; install Xcode."
  exit 1
fi

mkdir -p "$OUT"
"${CLEAN[@]}" "$PACKAGER" "$SRC" \
  --project-location "$OUT" \
  --app-name "$APP" \
  --bundle-identifier io.github.prometheas.ticket2task \
  --macos-only \
  --swift \
  --copy-resources \
  --no-open \
  --no-prompt \
  --force

PROJECT="$OUT/$APP/$APP.xcodeproj"

# Newer Xcodes (27) derive the app's bundle id from --app-name and ignore --bundle-identifier for
# the app, while the extension keeps the requested id. Xcode then refuses an appex whose id is not
# prefixed by its parent's. Pin the app id so both read io.github.prometheas.ticket2task(.Extension).
# Xcode 27 writes project.xcproj (JSON); older Xcodes write project.pbxproj. Rewrite whichever exists.
for pbx in "$PROJECT/project.xcproj" "$PROJECT/project.pbxproj"; do
  [[ -f "$pbx" ]] && /usr/bin/sed -i '' 's/io\.github\.prometheas\.Ticket-to-Task/io.github.prometheas.ticket2task/g' "$pbx"
done
echo "Xcode project: $PROJECT"

# Scan every argument, so a "--" forwarded by pnpm is harmless.
for arg in "$@"; do
  if [[ "$arg" == "--xcodebuild" ]]; then
    if ! "${CLEAN[@]}" "$DEV/usr/bin/xcodebuild" \
      -project "$PROJECT" \
      -scheme "$APP" \
      -configuration Debug \
      -derivedDataPath "$OUT/build" \
      CODE_SIGN_STYLE=Manual \
      CODE_SIGN_IDENTITY=- \
      CODE_SIGNING_REQUIRED=NO \
      DEVELOPMENT_TEAM="" \
      build; then
      echo "If the output above mentions the Xcode license: sudo xcodebuild -license accept"
      exit 1
    fi
    echo "App: $OUT/build/Build/Products/Debug/$APP.app"
    break
  fi
done
