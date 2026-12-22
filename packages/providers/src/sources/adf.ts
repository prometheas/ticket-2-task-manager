/** Flatten Atlassian Document Format to plain text. Good enough for a note. */
export function adfToText(node: unknown, depth = 0): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { type?: string; text?: string; content?: unknown[]; attrs?: Record<string, unknown> };
  switch (n.type) {
    case 'text': return n.text ?? '';
    case 'hardBreak': return '\n';
    case 'mention': return `@${String(n.attrs?.text ?? '').replace(/^@/, '')}`;
    case 'emoji': return String(n.attrs?.text ?? n.attrs?.shortName ?? '');
    case 'inlineCard': return String(n.attrs?.url ?? '');
    case 'rule': return '\n---\n';
    default: break;
  }
  const kids = (n.content ?? []).map((c) => adfToText(c, depth + 1));
  switch (n.type) {
    case 'doc': return kids.join('\n').trim();
    case 'paragraph': return kids.join('') + '\n';
    case 'heading': return `\n${kids.join('')}\n`;
    case 'bulletList': return kids.map((k) => `• ${k.trim()}`).join('\n') + '\n';
    case 'orderedList': return kids.map((k, i) => `${i + 1}. ${k.trim()}`).join('\n') + '\n';
    case 'listItem': return kids.join('');
    case 'codeBlock': return `\n${kids.join('')}\n`;
    case 'blockquote': return kids.map((k) => `> ${k}`).join('') + '\n';
    case 'table': return kids.join('\n') + '\n';
    case 'tableRow': return kids.join(' | ');
    case 'tableCell':
    case 'tableHeader': return kids.join('').trim();
    default: return kids.join('');
  }
}
