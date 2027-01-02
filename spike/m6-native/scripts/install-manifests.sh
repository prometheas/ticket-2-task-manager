#!/bin/bash
# Writes the native host manifests with the absolute helper path. Idempotent.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HELPER="$(find "$ROOT/build" -name TicketToTaskHelper -type f -perm -u+x | head -1)"
[[ -n "$HELPER" ]] || { echo "no built helper under build/"; exit 1; }
EXT_ID="${EXT_ID:-unknown}"
NAME=io.github.prometheas.ticket2task.json
write() { mkdir -p "$1"; sed -e "s|__HELPER_PATH__|$HELPER|" -e "s|__EXTENSION_ID__|$EXT_ID|" "$2" > "$1/$NAME"; echo "wrote $1/$NAME"; }
write "$HOME/Library/Application Support/Mozilla/NativeMessagingHosts" "$ROOT/manifests/mozilla.json"
for dir in "Google/Chrome" "Chromium"; do
  write "$HOME/Library/Application Support/$dir/NativeMessagingHosts" "$ROOT/manifests/chromium.json"
done
