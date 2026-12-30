import { describe, expect, it } from 'vitest';
import { adfToText } from '../src/sources/adf';

const text = (value: string) => ({ type: 'text', text: value });
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
const item = (value: string) => ({ type: 'listItem', content: [paragraph(text(value))] });

const doc = {
  type: 'doc',
  content: [
    paragraph(text('Intro')),
    { type: 'bulletList', content: [item('one'), item('two')] },
    paragraph(
      { type: 'mention', attrs: { text: '@Jane' } },
      text(' '),
      { type: 'inlineCard', attrs: { url: 'https://x.test' } },
      { type: 'hardBreak' },
      text('line'),
    ),
  ],
};

describe('adfToText', () => {
  it('flattens a document to plain text', () => {
    const result = adfToText(doc);
    expect(result).toBe('Intro\n• one\n• two\n@Jane https://x.test\nline');
    expect(result).not.toContain('[object Object]');
    expect(result).not.toContain('undefined');
  });

  it('puts each task and decision on its own line', () => {
    const entry = (type: string, state: string, value: string) => ({ type, attrs: { state }, content: [text(value)] });
    const result = adfToText({
      type: 'doc',
      content: [
        { type: 'taskList', content: [entry('taskItem', 'TODO', 'Buy milk'), entry('taskItem', 'DONE', 'Walk dog')] },
        paragraph(text('Then')),
        {
          type: 'decisionList',
          content: [entry('decisionItem', 'DECIDED', 'Ship'), entry('decisionItem', 'DECIDED', 'Rest')],
        },
        paragraph(text('End')),
      ],
    });
    expect(result).toBe('☐ Buy milk\n☑ Walk dog\nThen\n• Ship\n• Rest\nEnd');
  });

  it('answers an empty string for anything that is not a node', () => {
    expect(adfToText(null)).toBe('');
    expect(adfToText('plain')).toBe('');
  });
});
