import type { CredentialRef, CredentialStore } from '@t2tm/core';
import { storage } from '#imports';
import { createLock } from './lock';

export const credentials = storage.defineItem<Record<string, string>>('local:credentials', {
  fallback: {},
});

export class LocalCredentialStore implements CredentialStore {
  // Every write rewrites the whole map, so writes must not overlap.
  private readonly locked = createLock();

  async get(ref: CredentialRef): Promise<string | null> {
    const all = await credentials.getValue();
    return Object.hasOwn(all, ref) ? (all[ref] ?? null) : null;
  }

  async set(value: string): Promise<CredentialRef> {
    const ref = `cred_${crypto.randomUUID()}` as CredentialRef;
    await this.locked(async () => {
      await credentials.setValue({ ...(await credentials.getValue()), [ref]: value });
    });
    return ref;
  }

  async delete(ref: CredentialRef): Promise<void> {
    await this.locked(async () => {
      const all = { ...(await credentials.getValue()) };
      delete all[ref];
      await credentials.setValue(all);
    });
  }
}

export function credentialResolver(
  store: CredentialStore,
  account: { credentials: Record<string, CredentialRef> } | undefined,
): (fieldKey: string) => Promise<string | null> {
  return async (fieldKey) => {
    const ref = account?.credentials[fieldKey];
    return ref ? store.get(ref) : null;
  };
}
