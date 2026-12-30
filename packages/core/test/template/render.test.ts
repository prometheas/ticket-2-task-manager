import { describe, expect, test } from 'vitest';
import { parse } from '../../src/template/parse';
import { render } from '../../src/template/render';
import { DEFAULT_TEMPLATE, TemplateError } from '../../src/template/types';

function caught(src: string): TemplateError {
  try {
    parse(src);
  } catch (e) {
    expect(e).toBeInstanceOf(TemplateError);
    return e as TemplateError;
  }
  throw new Error('expected parse to throw');
}

describe('render', () => {
  test('substitutes variables', () => expect(render('{{key}}: {{title}}', { key: 'A-1', title: 'T' })).toBe('A-1: T'));

  test('unknown variable renders empty, never "undefined"', () => expect(render('[{{sprint}}]', {})).toBe('[]'));

  test('names inherited from Object.prototype are unknown too', () =>
    expect(render('[{{constructor}}{{#toString}}x{{/toString}}]', {})).toBe('[]'));

  test('section renders when non-empty and is skipped when empty', () => {
    expect(render('[{{#a}}x={{a}}{{/a}}]', { a: '1' })).toBe('[x=1]');
    expect(render('[{{#a}}x{{/a}}]', { a: '' })).toBe('[]');
    expect(render('[{{#a}}x{{/a}}]', {})).toBe('[]');
  });

  test('inverted section renders only when empty', () => {
    expect(render('[{{^a}}none{{/a}}]', { a: '' })).toBe('[none]');
    expect(render('[{{^a}}none{{/a}}]', {})).toBe('[none]');
    expect(render('[{{^a}}none{{/a}}]', { a: '1' })).toBe('[]');
  });

  test('sections nest', () => expect(render('{{#a}}x{{#b}}y{{/b}}{{/a}}', { a: '1', b: '' })).toBe('x'));

  test('unclosed section throws TemplateError with offset', () => {
    expect(caught('ab{{#a}}x').offset).toBe(2);
    expect(caught('{{#a}}{{^b}}x').offset).toBe(6);
  });

  test('mismatched or stray close throws at the closing tag', () => {
    expect(caught('{{#a}}x{{/b}}').offset).toBe(7);
    expect(caught('xy{{/x}}').offset).toBe(2);
  });

  test('collapses runs of blank lines and trims', () =>
    expect(render('\n\n a\n\n\n\n{{gone}}\n\nb \n\n', {})).toBe('a\n\nb'));

  test('default note renders with and without optional fields', () => {
    expect(render(DEFAULT_TEMPLATE.note, { url: 'u' })).toBe('u');
    expect(render(DEFAULT_TEMPLATE.note, { url: 'u', status: 'S', assignee: 'N', description: 'D' }))
      .toBe('u\n\nStatus: S\nAssignee: N\n\nD');
  });
});
