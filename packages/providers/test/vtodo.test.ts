import type { TaskDraft } from '@t2tm/core';
import { describe, expect, it } from 'vitest';
import { escapeText, fold, vtodo } from '../src/sinks/vtodo';

const meta = { uid: 't2tm-1', now: new Date('2026-12-31T12:00:00Z') };

const draft: TaskDraft = {
  title: 'Fix login',
  note: 'Line one;\nLine, two\\',
  url: 'https://x.test/t/1',
  dueDate: '2027-01-15',
  tags: ['work', 'bug'],
  project: 'Work',
  flagged: true,
  origin: { source: 'jira', instance: 'x.test', key: 'ABC-123', fetchedAt: '2026-12-31T11:59:58.123Z' },
};

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe('vtodo', () => {
  it('serialises every field', () => {
    expect(vtodo(draft, meta)).toBe(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//prometheas//ticket-2-task-manager//EN',
        'BEGIN:VTODO',
        'UID:t2tm-1',
        'DTSTAMP:20261231T120000Z',
        'X-T2TM-SOURCE:jira',
        'X-T2TM-INSTANCE:x.test',
        'X-T2TM-TICKET:ABC-123',
        'X-T2TM-SYNCED:20261231T115958Z',
        'SUMMARY:Fix login',
        'DESCRIPTION:Line one\\;\\nLine\\, two\\\\',
        'URL:https://x.test/t/1',
        'DUE;VALUE=DATE:20270115',
        'CATEGORIES:work,bug',
        'PRIORITY:1',
        'STATUS:NEEDS-ACTION',
        'END:VTODO',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    );
  });

  it('escapes the origin like any text', () => {
    const out = vtodo({ ...draft, origin: { ...draft.origin!, key: 'a;b,c' } }, meta);
    expect(out).toContain('X-T2TM-TICKET:a\\;b\\,c\r\n');
  });

  it('writes no stamp without an origin', () => {
    const { origin: _, ...plain } = draft;
    expect(vtodo(plain, meta)).not.toContain('X-T2TM-');
  });

  it('folds long lines without splitting a character', () => {
    const title = 'Café, '.repeat(20);
    const lines = vtodo({ ...draft, title }, meta).split('\r\n');
    for (const line of lines) expect(bytes(line)).toBeLessThanOrEqual(75);

    const start = lines.findIndex((line) => line.startsWith('SUMMARY:'));
    const end = lines.findIndex((line) => line.startsWith('DESCRIPTION:'));
    const summary = lines.slice(start, end);
    expect(summary.length).toBeGreaterThan(1);
    for (const line of summary.slice(1)) expect(line).toMatch(/^ /);
    expect(summary.join('\r\n').replaceAll('\r\n ', '')).toBe(`SUMMARY:${escapeText(title)}`);
  });

  it('leaves out what the draft does not have', () => {
    const text = vtodo({ title: 'T', note: '', url: '', tags: [], flagged: false }, meta);
    expect(text).not.toMatch(/^(PRIORITY|CATEGORIES|DUE|DESCRIPTION|URL)/m);
    expect(text).toContain('\r\nSUMMARY:T\r\nSTATUS:NEEDS-ACTION\r\n');
  });

  it('escapes a comma inside a tag, keeping it one category', () => {
    expect(vtodo({ ...draft, tags: ['a,b', 'c'] }, meta)).toContain('\r\nCATEGORIES:a\\,b,c\r\n');
  });

  it('keeps a line break in the url from starting a new property', () => {
    expect(vtodo({ ...draft, url: 'https://x.test/\r\nPRIORITY:9' }, meta)).toContain(
      '\r\nURL:https://x.test/PRIORITY:9\r\n',
    );
  });
});

describe('escapeText', () => {
  it('writes every kind of line break as \\n', () => {
    expect(escapeText('a\r\nb\rc\nd')).toBe('a\\nb\\nc\\nd');
  });
});

describe('fold', () => {
  it('leaves a 75-byte line alone and folds a 76-byte one', () => {
    expect(fold('x'.repeat(75))).toBe('x'.repeat(75));
    expect(fold('x'.repeat(76))).toBe(`${'x'.repeat(75)}\r\n x`);
  });
});
