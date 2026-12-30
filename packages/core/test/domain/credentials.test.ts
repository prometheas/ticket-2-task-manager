import { describe, expect, test } from 'vitest';
import { MemoryCredentialStore } from '../../src/domain/credentials';

describe('MemoryCredentialStore', () => {
  test('set returns a ref that get resolves', async () => {
    const store = new MemoryCredentialStore();
    const ref = await store.set('tok');
    expect(await store.get(ref)).toBe('tok');
  });

  test('delete makes get return null', async () => {
    const store = new MemoryCredentialStore();
    const ref = await store.set('tok');
    await store.delete(ref);
    expect(await store.get(ref)).toBeNull();
  });

  test('refs are not the secret', async () => {
    const store = new MemoryCredentialStore();
    const ref = await store.set('tok');
    expect(ref).not.toContain('tok');
  });
});
