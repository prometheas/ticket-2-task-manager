import { describe, expect, it } from 'vitest';
import { MATCHES, PERMISSIONS, buildManifest, manifestMatches } from '../utils/manifest';
import { registry } from '../utils/registry';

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

describe('buildManifest', () => {
  it('adds a gecko id and minimum version for firefox only', () => {
    const firefox = buildManifest({ browser: 'firefox', manifestVersion: 2 });
    expect(firefox.browser_specific_settings).toEqual({
      gecko: { id: 'ticket-2-task-manager@prometheas.github.io', strict_min_version: '128.0', data_collection_permissions: { required: ['none'] } },
    });
    expect(buildManifest({ browser: 'chrome', manifestVersion: 3 }).browser_specific_settings).toBeUndefined();
    expect(buildManifest({ browser: 'safari', manifestVersion: 2 }).browser_specific_settings).toBeUndefined();
  });

  it('shares name, permissions and host permissions across browsers', () => {
    for (const browser of ['chrome', 'firefox', 'safari']) {
      const m = buildManifest({ browser, manifestVersion: browser === 'chrome' ? 3 : 2 });
      expect(m.name).toBe('Ticket → Task');
      expect(m.permissions).toEqual(['storage']);
      expect(m.host_permissions).toEqual(PERMISSIONS);
    }
  });

  it('asks permission for sink hosts without running the content script there', () => {
    expect(PERMISSIONS).toEqual(manifestMatches(registry.permissionRules()));
    expect(buildManifest({ browser: 'chrome', manifestVersion: 3 }).host_permissions).toEqual(PERMISSIONS);
    expect(MATCHES).toEqual(manifestMatches(registry.hostRules()));
  });

  it('may call iCloud CalDAV but never runs there', () => {
    const icloud = 'https://caldav.icloud.com/*';
    expect(PERMISSIONS).toContain(icloud);
    expect(buildManifest({ browser: 'chrome', manifestVersion: 3 }).host_permissions).toContain(icloud);
    expect(MATCHES).not.toContain(icloud);
  });
});
