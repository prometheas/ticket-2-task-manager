#!/usr/bin/env bash
# Probe: can iCloud CalDAV see your Reminders lists, and do they keep our origin stamp (ADR 0011)?
#
# You run this yourself, on your machine, with an app-specific password from
# https://account.apple.com (Sign-In and Security). It never prints the password.
#
# It reads: your reminder list names, addresses and reminder counts.
# It writes: nothing, unless you answer y to the round trip. Then it puts one reminder named
# "ticket-2-task-manager probe (safe to delete)" into the list you pick, reads it back and deletes it.
set -euo pipefail

die() { echo "$*" >&2; exit 1; }

read -r -p "Apple Account email: " USER
read -r -s -p "App-specific password: " PW; echo
AUTH="$USER:$PW"
# -q comes first in every curl call: a ~/.curlrc setting (verbose, trace, insecure) could expose the password.
dav() { curl -q -sS -f -u "$AUTH" -X "$1" -H "Depth: $2" -H 'Content-Type: text/xml; charset=utf-8' --data "$3" "$4"; }

# Drops XML namespace prefixes, so <d:href> and <href xmlns="DAV:"> look alike.
bare() { tr -d '\r\n' | sed -E 's#<(/?)[A-Za-z0-9_-]+:#<\1#g'; }
# The text of the first such element on stdin; empty when there is none.
first() { { grep -o "<$1[^>]*>[^<]*</$1>" || true; } | sed -n '1s/<[^>]*>//gp'; }
# Makes href $1 absolute against origin $2. The password only ever goes to icloud.com over https.
resolve() {
  local url=$1 trusted='^https://([A-Za-z0-9-]+\.)*icloud\.com(:[0-9]+)?/'
  case $url in /*) url=$2$url ;; esac
  [[ $url =~ $trusted ]] || die "The server named an address outside icloud.com; stopping."
  printf '%s' "$url"
}

ROOT=https://caldav.icloud.com
echo "1. principal"
P=$(dav PROPFIND 0 '<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>' "$ROOT/" \
  | bare | { grep -o '<current-user-principal[^>]*>[^<]*<href[^>]*>[^<]*</href>' || true; } | first href) || P=
[ -n "$P" ] || die "No principal. Check the email and the app-specific password."
echo "   $P"
echo "2. calendar home"
URL=$(resolve "$P" "$ROOT")
H=$(dav PROPFIND 0 '<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>' "$URL" \
  | bare | { grep -o '<calendar-home-set[^>]*>[^<]*<href[^>]*>[^<]*</href>' || true; } | first href) || H=
[ -n "$H" ] || die "No calendar home."
H=$(resolve "$H" "$ROOT")
ORIGIN=$(printf '%s' "$H" | sed -E 's#^(https://[^/]+).*#\1#')
echo "   $H"
echo "3. collections that accept VTODO (reminder lists)"
XML=$(dav PROPFIND 1 '<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:displayname/><c:supported-calendar-component-set/></d:prop></d:propfind>' "$H" | bare) \
  || die "Could not list the collections, so nothing is known about your reminder lists."
# Decodes the few entities a displayname can carry; &amp; last, so &amp;lt; is not decoded twice.
entities() { sed -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&quot;/"/g' -e "s/&apos;/'/g" -e "s/&#39;/'/g" -e 's/&amp;/\&/g'; }
NAMES=()
URLS=()
DEFAULT=
while IFS= read -r block; do
  href=$(printf '%s' "$block" | first href)
  [ -n "$href" ] || continue
  URL=$(resolve "$href" "$ORIGIN")
  URL=${URL%/}/
  # iCloud also marks the home itself and the scheduling collections VTODO-capable; they are not lists.
  [ "$URL" = "${H%/}/" ] && continue
  case ${URL%/} in */outbox | */inbox | */notification | */notifications | */dropbox | */freebusy) continue ;; esac
  name=$(printf '%s' "$block" | first displayname | entities)
  [ -n "$name" ] || name=$(basename "${URL%/}")
  # The items too: on an upgraded account the legacy lists hold placeholders, and their titles say so.
  if ITEMS=$(dav REPORT 1 '<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VTODO"/></c:comp-filter></c:filter></c:calendar-query>' "$URL" | tr -d '\r' | sed 's/&#13;//g'); then
    N=$(printf '%s\n' "$ITEMS" | { grep -o '<[A-Za-z0-9_-]*:*response[ >]' || true; } | wc -l | tr -d ' ')
    TITLES=$(printf '%s\n' "$ITEMS" | { grep -o 'SUMMARY[^:]*:[^<]*' || true; } | sed -E 's/^SUMMARY[^:]*://' | awk 'NR <= 3')
  else
    N='?'
    TITLES=
  fi
  NAMES+=("$name")
  URLS+=("$URL")
  echo "   [${#NAMES[@]}] $name  ($N reminders)  $URL"
  [ -n "$TITLES" ] && printf '%s\n' "$TITLES" | sed 's/^/       - /'
  case $name in Reminders | 'Reminders ⚠️') DEFAULT=${#NAMES[@]} ;; esac
done <<< "$(printf '%s' "$XML" | awk '{gsub(/<response[ >]/, "\n<response>")}1' | { grep -E "<comp [^>]*name=[\"']VTODO[\"']" || true; })"
echo "Done. A list name ending in ⚠️ is the legacy CalDAV copy of a list that Reminders upgraded; what it holds"
echo "is not what the Reminders app shows. If every list ends in ⚠️, upgraded Reminders are not on CalDAV."
[ ${#NAMES[@]} -gt 0 ] || exit 0

echo
[ -n "$DEFAULT" ] || DEFAULT=1
read -r -p "Round trip: PUT one stamped test reminder into a list, read it back, delete it. Which list? [$DEFAULT, or n to skip] " ANSWER || ANSWER=n
[ -n "$ANSWER" ] || ANSWER=$DEFAULT
if ! [[ $ANSWER =~ ^[0-9]+$ ]] || [ "$ANSWER" -lt 1 ] || [ "$ANSWER" -gt ${#NAMES[@]} ]; then
  echo "Skipped the round trip."
  exit 0
fi
ANSWER=$((10#$ANSWER))
FIRST_NAME=${NAMES[$((ANSWER - 1))]}
FIRST_URL=${URLS[$((ANSWER - 1))]}
echo "   using \"$FIRST_NAME\""

ID="t2tm-probe-$(date +%s)"
NOW=$(date -u +%Y%m%dT%H%M%SZ)
ITEM="$FIRST_URL$ID.ics"
printf -v BODY '%s\r\n' \
  'BEGIN:VCALENDAR' 'VERSION:2.0' 'PRODID:-//prometheas//ticket-2-task-manager//EN' \
  'BEGIN:VTODO' "UID:$ID" "DTSTAMP:$NOW" \
  'X-T2TM-SOURCE:probe' 'X-T2TM-INSTANCE:localhost' 'X-T2TM-TICKET:PROBE-1' "X-T2TM-SYNCED:$NOW" \
  'SUMMARY:ticket-2-task-manager probe (safe to delete)' 'STATUS:NEEDS-ACTION' \
  'END:VTODO' 'END:VCALENDAR'

# Runs on every exit from here on (errors and Ctrl-C too), so the test reminder is not left behind.
cleanup() {
  local code
  code=$(curl -q -sS -o /dev/null -w '%{http_code}' -u "$AUTH" -X DELETE "$ITEM") || true
  case $code in
    2??) echo "   DELETE $code" ;;
    404) echo "   DELETE 404: the test reminder is already gone." ;;
    *)
      echo "   DELETE $code. Remove \"ticket-2-task-manager probe\" from Reminders by hand."
      echo "   $ITEM"
      ;;
  esac
}
trap cleanup EXIT

# 000 (no answer) and 5xx leave it unknown whether the reminder was stored, so carry on and clean up.
CODE=$(curl -q -sS -o /dev/null -w '%{http_code}' -u "$AUTH" -X PUT -H 'If-None-Match: *' -H 'Content-Type: text/calendar; charset=utf-8' --data-binary "$BODY" "$ITEM") || true
echo "   PUT $CODE"
case $CODE in
  2?? | 000 | 5??) ;;
  *)
    trap - EXIT
    die "   The server refused the test reminder; nothing was stored."
    ;;
esac

if GOT=$(curl -q -sS -f -u "$AUTH" "$ITEM"); then
  GOT=$(printf '%s\n' "$GOT" | sed -e ':a' -e 'N' -e '$!ba' -e 's/\r\n //g')
  MISSING=
  for prop in X-T2TM-SOURCE X-T2TM-INSTANCE X-T2TM-TICKET X-T2TM-SYNCED; do
    grep -q "^${prop}[:;]" <<< "$GOT" || MISSING="$MISSING $prop"
  done
  if [ -z "$MISSING" ]; then
    echo "   stamp kept: yes"
  else
    echo "   stamp kept: no, missing:$MISSING"
  fi
else
  echo "   GET failed, so the stamp could not be checked."
fi
