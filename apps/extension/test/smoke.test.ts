import { storage } from '#imports';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

const item = storage.defineItem<number>('local:n', { fallback: 1 });

describe('extension storage harness', () => {
  beforeEach(() => fakeBrowser.reset());

  it('reads the fallback, then the stored value', async () => {
    expect(await item.getValue()).toBe(1);
    await item.setValue(2);
    expect(await item.getValue()).toBe(2);
  });
});
