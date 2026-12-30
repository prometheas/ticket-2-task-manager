import { describe, expect, test } from 'vitest';
import { trackerAccountKey } from '../../src/domain/account';

describe('trackerAccountKey', () => {
  const instance = 'a.atlassian.net';

  test('same host and external id collapse to one key', () => {
    expect(trackerAccountKey({ sourceId: 'jira', instance, identity: { name: 'Y', externalId: 'u1' } }))
      .toBe(trackerAccountKey({ sourceId: 'jira', instance, identity: { name: 'Other', externalId: 'u1' } }));
  });

  test('different external ids on one host are different keys', () => {
    expect(trackerAccountKey({ sourceId: 'jira', instance, identity: { name: 'Y', externalId: 'u1' } }))
      .not.toBe(trackerAccountKey({ sourceId: 'jira', instance, identity: { name: 'Y', externalId: 'u2' } }));
  });

  test('missing identity keys as empty external id', () => {
    expect(trackerAccountKey({ sourceId: 'jira', instance })).toBe('jira|a.atlassian.net|');
  });
});
