import type { CredentialRef, CredentialStore } from '@t2tm/core';
import { storage } from '#imports';

export const credentials = storage.defineItem<Record<string, string>>('local:credentials', {
  fallback: {},
});

export class LocalCredentialStore implements CredentialStore {
  async get(ref: CredentialRef): Promise<string | null> {
    return (await credentials.getValue())[ref] ?? null;
  }

  async set(value: string): Promise<CredentialRef> {
    const ref = `cred_${crypto.randomUUID()}` as CredentialRef;
    const all = await credentials.getValue();
    await credentials.setValue({ ...all, [ref]: value });
    return ref;
  }

  async delete(ref: CredentialRef): Promise<void> {
    const all = { ...(await credentials.getValue()) };
    delete all[ref];
    await credentials.setValue(all);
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
