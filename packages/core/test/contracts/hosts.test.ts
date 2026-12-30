import { describe, expect, it } from 'vitest';
import { hostRuleForInstance, hostRuleMatches } from '../../src/contracts/hosts';

describe('hostRuleMatches', () => {
  const cloud = 'https://*.atlassian.net/*';

  it('matches the wildcard host itself and any subdomain', () => {
    expect(hostRuleMatches(cloud, 'https://acme.atlassian.net/browse/X-1')).toBe(true);
    expect(hostRuleMatches(cloud, 'https://a.b.atlassian.net/')).toBe(true);
    expect(hostRuleMatches(cloud, 'https://atlassian.net/')).toBe(true);
  });

  it('does not match lookalike hosts', () => {
    expect(hostRuleMatches(cloud, 'https://atlassian.net.evil.com/')).toBe(false);
    expect(hostRuleMatches(cloud, 'https://evilatlassian.net/')).toBe(false);
    expect(hostRuleMatches(cloud, 'https://evil.com/acme.atlassian.net')).toBe(false);
  });

  it('matches an exact host only', () => {
    expect(hostRuleMatches('https://github.com/*', 'https://GitHub.com/a/b')).toBe(true);
    expect(hostRuleMatches('https://github.com/*', 'https://gist.github.com/a')).toBe(false);
  });

  it('requires the scheme to match', () => {
    expect(hostRuleMatches(cloud, 'http://acme.atlassian.net/browse/X-1')).toBe(false);
    expect(hostRuleMatches('http://github.com/*', 'https://github.com/')).toBe(false);
  });

  it('requires a port named in the rule', () => {
    const local = 'http://localhost:4173/*';
    expect(hostRuleMatches(local, 'http://localhost:4173/browse/X-1')).toBe(true);
    expect(hostRuleMatches(local, 'http://localhost:5000/')).toBe(false);
    expect(hostRuleMatches(local, 'http://localhost/')).toBe(false);
    expect(hostRuleMatches('https://example.com:443/*', 'https://example.com/')).toBe(true);
  });

  it('matches any port when the rule names none', () => {
    expect(hostRuleMatches('http://localhost/*', 'http://localhost:4173/')).toBe(true);
  });

  it('treats /* as any path and anything else as an exact path', () => {
    expect(hostRuleMatches('https://example.com/*', 'https://example.com/a/b?c=1#d')).toBe(true);
    const exact = 'https://example.com/a/b';
    expect(hostRuleMatches(exact, 'https://example.com/a/b?c=1')).toBe(true);
    expect(hostRuleMatches(exact, 'https://example.com/a/b/c')).toBe(false);
    expect(hostRuleMatches(exact, 'https://example.com/a')).toBe(false);
  });

  it.each([
    '',
    'example.com',
    '*://example.com/*',
    'ftp://example.com/*',
    'https://example.com',
    'https:///*',
    'https://*/*',
    'https://a.*.com/*',
    'https://*example.com/*',
    'https://user@example.com/*',
    'https://exa mple.com/*',
    'https://example.com:abc/*',
    'https://example.com/a/*',
    'https://example.com/?q=1',
  ])('returns false for the unsupported rule %j', (rule) => {
    expect(hostRuleMatches(rule, 'https://example.com/a/b')).toBe(false);
  });

  it('returns false for an unparseable URL', () => {
    expect(hostRuleMatches('https://example.com/*', 'not a url')).toBe(false);
    expect(hostRuleMatches('https://example.com/*', '')).toBe(false);
  });
});

describe('hostRuleForInstance', () => {
  it('builds an https any-path rule', () => {
    expect(hostRuleForInstance('acme.atlassian.net')).toBe('https://acme.atlassian.net/*');
  });
});
