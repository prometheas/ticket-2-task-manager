#!/bin/bash
# Self-signed code-signing identity so TCC grants survive rebuilds (ad-hoc "-" gets a new cdhash every build).
set -euo pipefail
NAME="Ticket to Task Dev"
DIR="$(cd "$(dirname "$0")/.." && pwd)/certs"
mkdir -p "$DIR"; cd "$DIR"
if security find-identity -v -p codesigning | grep -q "$NAME"; then echo "identity '$NAME' already in keychain"; exit 0; fi
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -keyout dev.key -out dev.crt \
  -subj "/CN=$NAME" -addext "keyUsage=digitalSignature" -addext "extendedKeyUsage=codeSigning"
openssl pkcs12 -export -inkey dev.key -in dev.crt -out dev.p12 -passout pass:spike
security import dev.p12 -k "$HOME/Library/Keychains/login.keychain-db" -P spike -T /usr/bin/codesign
echo "A macOS password prompt follows: it trusts the '$NAME' certificate for code signing in your login keychain only."
security add-trusted-cert -r trustRoot -p codeSign -k "$HOME/Library/Keychains/login.keychain-db" dev.crt
security find-identity -v -p codesigning | grep "$NAME"
