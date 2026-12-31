import {
  deliver,
  mergeLayers,
  ticketFromDetected,
  trackerAccountKey,
  type ConnectorContext,
  type CredentialRef,
  type CredentialStore,
  type Handlers,
  type Identity,
  type Registry,
  type TrackerAccount,
} from '@t2tm/core';
import { createAccountHandlers } from './account-handlers';
import { credentialResolver } from './credentials';
import { newId } from './ids';
import { createLock } from './lock';
import { prefs, sinkAccounts, trackerAccounts } from './storage';

export interface HandlerDeps {
  registry: Registry;
  fetch: typeof fetch;
  openOptionsPage(): Promise<void>;
  now(): Date;
  credentials: CredentialStore;
}

/** Newest `lastSeenAt` first, then newest `discoveredAt`. */
function byLastSeen(a: TrackerAccount, b: TrackerAccount): number {
  return (
    (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? '') ||
    b.discoveredAt.localeCompare(a.discoveredAt)
  );
}

export function createHandlers(deps: HandlerDeps): Handlers {
  const { registry } = deps;
  // One lock for every account and prefs write.
  const locked = createLock();

  function ctxFor<A extends { credentials: Record<string, CredentialRef> }>(account?: A) {
    return {
      fetch: deps.fetch,
      account,
      credential: credentialResolver(deps.credentials, account),
    };
  }

  /** Who is signed in, and, when a stored account's credentials told, which account that was. */
  async function identify(
    sourceId: string,
    instance: string,
  ): Promise<{ identity?: Identity; accountId?: string }> {
    const { capabilities, connector } = registry.source(sourceId);
    if (!capabilities.identity) return {};
    // Session first: a stored token would hide that someone else is signed in to the browser.
    const signedIn = await connector.identify?.(instance, ctxFor());
    if (signedIn) return { identity: signedIn };
    const [account] = accountsOn(await trackerAccounts.getValue(), sourceId, instance);
    if (!account || Object.keys(account.credentials).length === 0) return {};
    const identity = await connector.identify?.(instance, ctxFor(account));
    return identity ? { identity, accountId: account.id } : {};
  }

  /** Accounts on a lowercase host, most recently seen first. */
  function accountsOn(
    accounts: readonly TrackerAccount[],
    sourceId: string,
    instance: string,
  ): TrackerAccount[] {
    return accounts
      .filter((a) => a.sourceId === sourceId && a.instance.toLowerCase() === instance)
      .sort(byLastSeen);
  }

  /**
   * With a user id: that user's account, else one on the instance not yet tied to a user.
   * Without: the most recently seen account on the instance.
   */
  function findAccount(
    accounts: readonly TrackerAccount[],
    sourceId: string,
    instance: string,
    identity: Identity | undefined,
  ): TrackerAccount | undefined {
    const onInstance = accountsOn(accounts, sourceId, instance);
    if (!identity?.externalId) return onInstance[0];
    const key = trackerAccountKey({ sourceId, instance, identity });
    return (
      onInstance.find((a) => trackerAccountKey({ ...a, instance }) === key) ??
      onInstance.find((a) => !a.identity?.externalId)
    );
  }

  return {
    ...createAccountHandlers(deps.credentials, locked),

    'ticket:resolve': async ({ sourceId, detected, page }) => {
      const url = ticketFromDetected(sourceId, detected, deps.now());
      const [account] = accountsOn(
        await trackerAccounts.getValue(),
        sourceId,
        detected.instance.toLowerCase(),
      );
      const ctx: ConnectorContext = ctxFor(account);
      let api;
      try {
        api = await registry.source(sourceId).connector.fetchTicket(detected, ctx);
      } catch (err) {
        // The page and url layers still make a usable ticket.
        console.debug('[t2tm] ticket:resolve fell back', err);
        api = undefined;
      }
      return mergeLayers({ url, dom: page, api });
    },

    'account:ensure': async ({ sourceId, instance: host }) => {
      const instance = host.toLowerCase();
      // Outside the lock: a slow tracker must not stall other account writes.
      const { identity, accountId } = await identify(sourceId, instance);
      return locked(async () => {
        const accounts = await trackerAccounts.getValue();
        const seenAt = deps.now().toISOString();
        // Credentials belong to their account, whoever they name now. Matching by identity could
        // add an account without them that then takes this one's place as most recently seen.
        const owner = accounts.find((a) => a.id === accountId);
        const found = owner ?? findAccount(accounts, sourceId, instance, identity);
        const account: TrackerAccount = found
          ? {
              ...found,
              identity:
                !owner && found.identity?.externalId ? found.identity : (identity ?? found.identity),
              lastSeenAt: seenAt,
            }
          : {
              id: newId('trk'),
              sourceId,
              instance,
              label: `${registry.source(sourceId).name} · ${instance}`,
              identity,
              credentials: {},
              settings: {},
              defaults: {},
              discoveredAt: seenAt,
              lastSeenAt: seenAt,
            };
        await trackerAccounts.setValue(
          found ? accounts.map((a) => (a === found ? account : a)) : [...accounts, account],
        );
        return { account, discovered: !found };
      });
    },

    'task:send': async ({ draft, sinkAccountId }) => {
      const account = (await sinkAccounts.getValue()).find((a) => a.id === sinkAccountId);
      if (!account) {
        return { kind: 'error', message: 'That task app account no longer exists.', retryable: false };
      }
      const result = await deliver(registry.sink(account.sinkId), draft, account, ctxFor(account));
      if (result.kind !== 'error') {
        await locked(async () =>
          prefs.setValue({ ...(await prefs.getValue()), lastSinkAccountId: account.id }),
        );
      }
      return result;
    },

    'sink:verify': async ({ sinkAccountId }) => {
      const account = (await sinkAccounts.getValue()).find((a) => a.id === sinkAccountId);
      if (!account) return { ok: false, message: 'Account not found.' };
      const sink = registry.sink(account.sinkId);
      const verdict = await sink.verify?.(account, ctxFor(account));
      return verdict ?? { ok: true, message: 'Nothing to verify for this app.' };
    },

    'settings:open': async () => {
      await deps.openOptionsPage();
      return { ok: true };
    },
  };
}
