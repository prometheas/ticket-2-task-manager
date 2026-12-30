import {
  deliver,
  mergeLayers,
  ticketFromDetected,
  trackerAccountKey,
  type ConnectorContext,
  type Handlers,
  type Identity,
  type Registry,
  type TrackerAccount,
} from '@t2tm/core';
import { newId } from './ids';
import { prefs, sinkAccounts, trackerAccounts } from './storage';

export interface HandlerDeps {
  registry: Registry;
  fetch: typeof fetch;
  openOptionsPage(): Promise<void>;
  now(): Date;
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
  // No credential store until a later milestone.
  const context = { fetch: deps.fetch, credential: async () => null };

  async function identify(sourceId: string, instance: string): Promise<Identity | undefined> {
    const { capabilities, connector } = registry.source(sourceId);
    if (!capabilities.identity) return undefined;
    return (await connector.identify?.(instance, context)) ?? undefined;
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
    const onInstance = accounts.filter((a) => a.sourceId === sourceId && a.instance === instance);
    if (!identity?.externalId) return onInstance.sort(byLastSeen)[0];
    const key = trackerAccountKey({ sourceId, instance, identity });
    return (
      onInstance.find((a) => trackerAccountKey(a) === key) ??
      onInstance.find((a) => !a.identity?.externalId)
    );
  }

  return {
    'ticket:resolve': async ({ sourceId, detected, page }) => {
      const url = ticketFromDetected(sourceId, detected, deps.now());
      const account = (await trackerAccounts.getValue()).find(
        (a) => a.sourceId === sourceId && a.instance === detected.instance,
      );
      const ctx: ConnectorContext = { ...context, account };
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

    'account:ensure': async ({ sourceId, instance }) => {
      const identity = await identify(sourceId, instance);
      const accounts = await trackerAccounts.getValue();
      const seenAt = deps.now().toISOString();
      const found = findAccount(accounts, sourceId, instance, identity);
      const account: TrackerAccount = found
        ? {
            ...found,
            identity: found.identity?.externalId ? found.identity : (identity ?? found.identity),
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
    },

    'task:send': async ({ draft, sinkAccountId }) => {
      const account = (await sinkAccounts.getValue()).find((a) => a.id === sinkAccountId);
      if (!account) {
        return { kind: 'error', message: 'That task app account no longer exists.', retryable: false };
      }
      const result = await deliver(registry.sink(account.sinkId), draft, account, context);
      if (result.kind !== 'error') {
        await prefs.setValue({ ...(await prefs.getValue()), lastSinkAccountId: account.id });
      }
      return result;
    },

    'sink:verify': async ({ sinkAccountId }) => {
      const account = (await sinkAccounts.getValue()).find((a) => a.id === sinkAccountId);
      if (!account) return { ok: false, message: 'Account not found.' };
      const sink = registry.sink(account.sinkId);
      const verdict = await sink.verify?.(account, context);
      return verdict ?? { ok: true, message: 'Nothing to verify for this app.' };
    },

    'settings:open': async () => {
      await deps.openOptionsPage();
      return { ok: true };
    },
  };
}
