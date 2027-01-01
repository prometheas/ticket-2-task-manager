import type { TaskDraft, TaskOrigin } from '@t2tm/core';

const MAX_LINE_BYTES = 75;

/** Escapes a TEXT value (RFC 5545, section 3.3.11). */
export function escapeText(s: string): string {
  return s.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');
}

/** Folds a content line at 75 bytes, between characters (RFC 5545, section 3.1). */
export function fold(line: string): string {
  const encoder = new TextEncoder();
  let folded = '';
  let used = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (used + size > MAX_LINE_BYTES) {
      folded += '\r\n ';
      used = 1;
    }
    folded += char;
    used += size;
  }
  return folded;
}

/** `YYYYMMDDTHHMMSSZ` */
function utcStamp(date: Date): string {
  return date.toISOString().replace(/\.\d+/, '').replace(/[-:]/g, '');
}

/** Ours, for the M6 scan: which ticket, and the tracker state it reflects. */
function stamp(origin: TaskOrigin): string[] {
  return [
    `X-T2TM-SOURCE:${escapeText(origin.source)}`,
    `X-T2TM-INSTANCE:${escapeText(origin.instance)}`,
    `X-T2TM-TICKET:${escapeText(origin.key)}`,
    `X-T2TM-SYNCED:${utcStamp(new Date(origin.fetchedAt))}`,
  ];
}

/** An iCalendar object holding the draft as one VTODO. `project` is the list, so it is not in here. */
export function vtodo(draft: TaskDraft, { uid, now }: { uid: string; now: Date }): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//prometheas//ticket-2-task-manager//EN',
    'BEGIN:VTODO',
    `UID:${uid}`,
    `DTSTAMP:${utcStamp(now)}`,
    ...(draft.origin ? stamp(draft.origin) : []),
    `SUMMARY:${escapeText(draft.title)}`,
    ...(draft.note ? [`DESCRIPTION:${escapeText(draft.note)}`] : []),
    // A URI value takes no escaping, so a line break would start a new property.
    ...(draft.url ? [`URL:${draft.url.replace(/[\r\n]/g, '')}`] : []),
    ...(draft.dueDate ? [`DUE;VALUE=DATE:${draft.dueDate.replaceAll('-', '')}`] : []),
    ...(draft.tags.length ? [`CATEGORIES:${draft.tags.map(escapeText).join(',')}`] : []),
    // CalDAV has no flag; Reminders shows this as high priority.
    ...(draft.flagged ? ['PRIORITY:1'] : []),
    'STATUS:NEEDS-ACTION',
    'END:VTODO',
    'END:VCALENDAR',
  ];
  return lines.map((line) => `${fold(line)}\r\n`).join('');
}
