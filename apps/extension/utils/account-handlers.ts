import type { CredentialStore, Handlers, SinkAccount, TrackerAccount } from '@t2tm/core';
import type { createLock } from './lock';
import { prefs, sinkAccounts, trackerAccounts } from './storage';

interface AccountList {
  getValue(): Promise<(TrackerAccount | SinkAccount)[]>;
  setValue(accounts: (TrackerAccount | SinkAccount)[]): Promise<void>;
}

function listFor(kind: 'tracker' | 'sink'): AccountList {
  return kind === 'tracker' ? trackerAccounts : sinkAccounts;
}

/** The messages that change stored accounts and their secrets. */
export function createAccountHandlers(
  store: CredentialStore,
  locked: ReturnType<typeof createLock>,
): Pick<Handlers, 'account:secret' | 'account:upsert' | 'account:remove'> {
  return {
    'account:secret': ({ kind, accountId, fieldKey, value }) =>
      locked(async () => {
        const list = listFor(kind);
        const accounts = await list.getValue();
        const account = accounts.find((a) => a.id === accountId);
        if (!account) throw new Error('Account not found.');

        const { [fieldKey]: oldRef, ...refs } = account.credentials;
        const newRef = value === null ? null : await store.set(value);
        if (newRef) refs[fieldKey] = newRef;
        try {
          await list.setValue(
            accounts.map((a) => (a === account ? { ...account, credentials: refs } : a)),
          );
        } catch (e) {
          // No account points at it, so nothing would ever delete it.
          if (newRef) await store.delete(newRef);
          throw e;
        }
        // Deleted last, so the account never points at a missing secret.
        if (oldRef) await store.delete(oldRef);
        return { ok: true };
      }),

    'account:upsert': (msg) =>
      locked(async () => {
        const list = listFor(msg.kind);
        const accounts = await list.getValue();
        const incoming =
          msg.kind === 'tracker'
            ? { ...msg.account, instance: msg.account.instance.toLowerCase() }
            : msg.account;
        const found = accounts.find((a) => a.id === incoming.id);
        // Only account:secret writes refs.
        const account = { ...incoming, credentials: found?.credentials ?? {} };
        // The sender's copy may be stale in what only discovery writes.
        if (msg.kind === 'tracker' && found) {
          const { identity, discoveredAt, lastSeenAt } = found as TrackerAccount;
          Object.assign(account, { identity, discoveredAt, lastSeenAt });
        }
        await list.setValue(
          found ? accounts.map((a) => (a === found ? account : a)) : [...accounts, account],
        );
        return { ok: true };
      }),

    'account:remove': ({ kind, accountId }) =>
      locked(async () => {
        const list = listFor(kind);
        const accounts = await list.getValue();
        const account = accounts.find((a) => a.id === accountId);
        await list.setValue(accounts.filter((a) => a !== account));
        for (const ref of Object.values(account?.credentials ?? {})) await store.delete(ref);
        if (kind === 'sink') {
          const { lastSinkAccountId, ...rest } = await prefs.getValue();
          if (lastSinkAccountId === accountId) await prefs.setValue(rest);
        }
        return { ok: true };
      }),
  };
}
