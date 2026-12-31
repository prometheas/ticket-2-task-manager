import type { CredentialRef } from '@t2tm/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { credentialResolver, credentials, LocalCredentialStore } from '../utils/credentials';

describe('LocalCredentialStore', () => {
  beforeEach(() => fakeBrowser.reset());

  it('set returns a cred_ ref and get round-trips', async () => {
    const store = new LocalCredentialStore();
    const ref = await store.set('secret');
    expect(ref).toMatch(/^cred_[0-9a-f-]{36}$/);
    expect(ref).not.toBe('secret');
    expect(await store.get(ref)).toBe('secret');
  });

  it('stores values under local:credentials, not elsewhere', async () => {
    const ref = await new LocalCredentialStore().set('secret');
    expect((await credentials.getValue())[ref]).toBe('secret');
  });

  it('delete removes the value; unknown ref reads null', async () => {
    const store = new LocalCredentialStore();
    const ref = await store.set('secret');
    await store.delete(ref);
    expect(await store.get(ref)).toBeNull();
    expect(await store.get('cred_unknown' as CredentialRef)).toBeNull();
    expect(await credentials.getValue()).toEqual({});
  });
});

describe('LocalCredentialStore hardening', () => {
  beforeEach(() => fakeBrowser.reset());

  it('keeps both values of concurrent sets', async () => {
    const store = new LocalCredentialStore();
    const [a, b] = await Promise.all([store.set('a'), store.set('b')]);
    expect(await credentials.getValue()).toEqual({ [a]: 'a', [b]: 'b' });
  });

  it('reads null for an inherited property name', async () => {
    expect(await new LocalCredentialStore().get('__proto__' as CredentialRef)).toBeNull();
  });
});

describe('credentialResolver', () => {
  beforeEach(() => fakeBrowser.reset());

  it('resolves the value for a known field and null otherwise', async () => {
    const store = new LocalCredentialStore();
    const ref = await store.set('tok');
    const resolve = credentialResolver(store, { credentials: { apiToken: ref } });
    expect(await resolve('apiToken')).toBe('tok');
    expect(await resolve('password')).toBeNull();
  });

  it('without an account returns null', async () => {
    const resolve = credentialResolver(new LocalCredentialStore(), undefined);
    expect(await resolve('apiToken')).toBeNull();
  });
});
