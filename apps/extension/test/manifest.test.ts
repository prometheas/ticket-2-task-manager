import { describe, expect, it } from 'vitest';
import { MATCHES, manifestMatches } from '../utils/manifest';

describe('manifestMatches', () => {
  it('strips ports and drops duplicates, keeping order', () => {
    expect(
      manifestMatches([
        'https://*.atlassian.net/*',
        'http://localhost:4173/*',
        'http://localhost/*',
        'https://*.atlassian.net/*',
      ]),
    ).toEqual(['https://*.atlassian.net/*', 'http://localhost/*']);
  });

  it('derives MATCHES from the registered providers', () => {
    expect(MATCHES).toContain('https://*.atlassian.net/*');
  });
});
