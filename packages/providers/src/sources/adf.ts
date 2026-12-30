interface AdfNode {
  type?: string;
  text?: string;
  content?: unknown[];
  attrs?: Record<string, unknown>;
}

/** Flattens Atlassian Document Format to plain text. */
export function adfToText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as AdfNode;
  switch (n.type) {
    case 'text':
      return n.text ?? '';
    case 'hardBreak':
      return '\n';
    case 'mention':
      return `@${String(n.attrs?.text ?? '').replace(/^@/, '')}`;
    case 'emoji':
      return String(n.attrs?.text ?? n.attrs?.shortName ?? '');
    case 'inlineCard':
      return String(n.attrs?.url ?? '');
    case 'rule':
      return '\n---\n';
  }

  const kids = (n.content ?? []).map(adfToText);
  switch (n.type) {
    case 'doc':
      return kids.join('').trim();
    case 'paragraph':
      return `${kids.join('')}\n`;
    case 'heading':
    case 'codeBlock':
      return `\n${kids.join('')}\n`;
    case 'bulletList':
      return `${kids.map((kid) => `• ${kid.trim()}`).join('\n')}\n`;
    case 'orderedList':
      return `${kids.map((kid, i) => `${i + 1}. ${kid.trim()}`).join('\n')}\n`;
    case 'blockquote':
      return `${kids.map((kid) => `> ${kid}`).join('')}\n`;
    case 'table':
      return `${kids.join('\n')}\n`;
    // Task and decision items hold inline nodes directly, so each one ends its own line.
    case 'taskItem':
      return `${n.attrs?.state === 'DONE' ? '☑' : '☐'} ${kids.join('').trim()}\n`;
    case 'decisionItem':
      return `• ${kids.join('').trim()}\n`;
    case 'tableRow':
      return kids.join(' | ');
    case 'tableCell':
    case 'tableHeader':
      return kids.join('').trim();
    default:
      return kids.join('');
  }
}
