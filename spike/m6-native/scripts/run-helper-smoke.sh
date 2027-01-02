#!/bin/bash
# Pipes framed ping and lists requests into the helper binary, prints the replies. No browser involved.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HELPER="$(find "$ROOT/build" -name TicketToTaskHelper -type f -perm -u+x | head -1)"
frame() { local body="$1"; local len=${#body}; printf "$(printf '\\x%02x\\x%02x\\x%02x\\x%02x' $((len&255)) $(((len>>8)&255)) $(((len>>16)&255)) $(((len>>24)&255)))%s" "$body"; }
{ frame '{"id":"1","method":"ping"}'; frame '{"id":"2","method":"lists"}'; } | "$HELPER" | tr -c '[:print:]\n' '.'
echo
