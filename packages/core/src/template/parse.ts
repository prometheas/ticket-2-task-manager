import { TemplateError } from './types';
import type { TemplateNode } from './types';

const TAG = /\{\{\s*([#^/]?)\s*(\w+)\s*\}\}/g;

export function parse(src: string): TemplateNode[] {
  const root: TemplateNode[] = [];
  const open: { name: string; offset: number; parent: TemplateNode[] }[] = [];
  let children = root;
  let end = 0;

  for (const match of src.matchAll(TAG)) {
    const [tag, sigil, name = ''] = match;
    if (match.index > end) children.push({ kind: 'text', text: src.slice(end, match.index) });
    end = match.index + tag.length;

    if (sigil === '#' || sigil === '^') {
      const section: TemplateNode = { kind: 'section', name, inverted: sigil === '^', children: [] };
      children.push(section);
      open.push({ name, offset: match.index, parent: children });
      children = section.children;
    } else if (sigil === '/') {
      const section = open.pop();
      if (section?.name !== name) {
        throw new TemplateError(`Unexpected closing tag {{/${name}}}`, match.index);
      }
      children = section.parent;
    } else {
      children.push({ kind: 'var', name });
    }
  }

  const unclosed = open.pop();
  if (unclosed) throw new TemplateError(`Unclosed section ${unclosed.name}`, unclosed.offset);
  if (end < src.length) children.push({ kind: 'text', text: src.slice(end) });
  return root;
}
