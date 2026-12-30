import { parse } from './parse';
import type { TemplateNode } from './types';

export function render(src: string, vars: Record<string, string>): string {
  return walk(parse(src), vars).replace(/\n{3,}/g, '\n\n').trim();
}

function walk(nodes: TemplateNode[], vars: Record<string, string>): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'text') {
      out += node.text;
      continue;
    }
    // Own properties only, so `{{constructor}}` is as unknown as any other name.
    const value = Object.hasOwn(vars, node.name) ? (vars[node.name] ?? '') : '';
    if (node.kind === 'var') out += value;
    else if ((value !== '') !== node.inverted) out += walk(node.children, vars);
  }
  return out;
}
