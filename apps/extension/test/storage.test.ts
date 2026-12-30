import { DEFAULT_TEMPLATE } from '@t2tm/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { newId } from '../utils/ids';
import { prefs, sinkAccounts, templates, trackerAccounts } from '../utils/storage';

describe('extension storage', () => {
  beforeEach(() => fakeBrowser.reset());

  it('starts with no accounts', async () => {
    expect(await trackerAccounts.getValue()).toEqual([]);
    expect(await sinkAccounts.getValue()).toEqual([]);
  });

  it('starts with the default template', async () => {
    expect(await templates.getValue()).toEqual([DEFAULT_TEMPLATE]);
  });

  it('starts with empty prefs', async () => {
    expect(await prefs.getValue()).toEqual({});
  });
});

describe('newId', () => {
  it('prefixes a random UUID', () => {
    expect(newId('snk')).toMatch(/^snk_[0-9a-f-]{36}$/);
  });
});
