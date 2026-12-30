/**
 * A WebExtension match pattern, limited to `<scheme>://<host>/<path>`:
 * scheme `http` or `https`; host optionally prefixed with `*.` and optionally
 * carrying a port; path `/*` or an exact path.
 */
export type HostRule = string;

const RULE = /^(https?):\/\/(\*\.)?([^/\\?#@*]+)(\/[^?#]*)$/;
const DEFAULT_PORTS: Record<string, string> = { 'http:': '80', 'https:': '443' };

function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export function hostRuleMatches(rule: HostRule, url: string): boolean {
  const match = RULE.exec(rule);
  if (!match) return false;
  const [, scheme, wildcard, host = '', path = ''] = match;
  const anyPath = path === '/*';
  if (!anyPath && path.includes('*')) return false;

  const pattern = parse(`${scheme}://${host}${path}`);
  const target = parse(url);
  if (!pattern || !target || target.protocol !== pattern.protocol) return false;

  // Read the port from the rule text: URL drops default ports.
  const port = /:(\d+)$/.exec(host)?.[1];
  if (port && port !== (target.port || DEFAULT_PORTS[target.protocol])) return false;

  const hostMatches =
    target.hostname === pattern.hostname ||
    (wildcard !== undefined && target.hostname.endsWith(`.${pattern.hostname}`));

  return hostMatches && (anyPath || target.pathname === pattern.pathname);
}

export function hostRuleForInstance(instance: string): HostRule {
  return `https://${instance}/*`;
}
