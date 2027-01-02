#!/bin/bash
# Generate the Xcode project and build everything. CODE_SIGN_IDENTITY defaults to the dev identity; pass "-" for ad-hoc.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
XCODEGEN="${XCODEGEN:-xcodegen}"
export CODE_SIGN_IDENTITY="${CODE_SIGN_IDENTITY:-Ticket to Task Dev}"
cd "$ROOT"
[[ -f Extension/Resources/manifest.json ]] || { echo "copy the Safari build into Extension/Resources first (Task 5)"; exit 1; }
env -u DEVELOPER_DIR -u SDKROOT "$XCODEGEN" generate --spec project.yml
env -u DEVELOPER_DIR -u SDKROOT xcodebuild -project TicketToTaskSpike.xcodeproj -scheme TicketToTask \
  -configuration Debug -derivedDataPath DerivedData CODE_SIGN_IDENTITY="$CODE_SIGN_IDENTITY" build | tail -3
rm -rf build && mkdir build
cp -R DerivedData/Build/Products/Debug/TicketToTask.app build/
cp -R DerivedData/Build/Products/Debug/TicketToTaskHelper.app build/ 2>/dev/null || true
codesign -dv --verbose=2 build/TicketToTask.app 2>&1 | grep -E 'Identifier|Authority|Signature'
find build -name TicketToTaskHelper -type f
