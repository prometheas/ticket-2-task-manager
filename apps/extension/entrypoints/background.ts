import type { SendResult } from '@t2tm/core';
import { newId } from '@t2tm/core';
import { browser, defineBackground } from '#imports';
import { onMessage, sendToTab, type Msg } from '@/utils/messaging';
import { registry } from '@/utils/registry';
import { customInstances, prefs, pushHistory, sinkAccounts } from '@/utils/storage';

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(async () => {
    browser.contextMenus.create({ id: 't2t-send', title: 'Send ticket to task app…', contexts: ['page', 'action'] });
    await reRegisterCustomInstances();
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 't2t-send' && tab?.id) sendToTab(tab.id, { type: 'page:togglePanel' }).catch(() => openPopupFallback());
  });

  browser.commands.onCommand.addListener(async (command) => {
    if (command !== 'send-ticket') return;
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) sendToTab(tab.id, { type: 'page:quickSend' }).catch(() => openPopupFallback());
  });

  onMessage(async (msg: Msg, sender) => {
    switch (msg.type) {
      case 'task:send': {
        const accounts = await sinkAccounts.getValue();
        const account = accounts.find((a) => a.id === msg.sinkAccountId);
        if (!account) return { kind: 'error', message: 'That destination no longer exists.' } satisfies SendResult;
        const sink = registry.sink(account.sinkId);
        let result: SendResult;
        try {
          result = await sink.send(msg.task, account, { fetch });
        } catch (e) {
          result = { kind: 'error', message: (e as Error).message };
        }
        const tabId = msg.tabId ?? sender.tab?.id;
        if (result.kind === 'open-url') await openUrlInTab(tabId, result.url);
        await prefs.setValue({ ...(await prefs.getValue()), lastSinkAccountId: account.id });
        await pushHistory({
          id: newId('h'),
          at: new Date().toISOString(),
          ticketKey: msg.ticket.key,
          ticketUrl: msg.ticket.url,
          title: msg.task.title,
          sinkAccountId: account.id,
          sinkLabel: account.label,
          result: result.kind,
          message: result.message,
          resultUrl: result.kind === 'created' ? result.url : undefined,
        });
        return result;
      }
      case 'sink:verify': {
        const account = (await sinkAccounts.getValue()).find((a) => a.id === msg.sinkAccountId);
        if (!account) return { ok: false, message: 'Account not found.' };
        const sink = registry.sink(account.sinkId);
        if (!sink.verify) return { ok: true, message: 'Nothing to verify for this app.' };
        return sink.verify(account, { fetch });
      }
      case 'settings:open': {
        // Content scripts cannot call runtime.openOptionsPage; only extension pages can.
        await browser.runtime.openOptionsPage();
        return { ok: true };
      }
      case 'instances:register': {
        return registerInstance(msg.sourceId, msg.host);
      }
      default:
        return { ok: true };
    }
  });
});

async function openUrlInTab(tabId: number | undefined, url: string) {
  if (tabId !== undefined) {
    try { await sendToTab(tabId, { type: 'page:openUrl', url }); return; } catch { /* no content script there */ }
    try { await browser.tabs.update(tabId, { url }); return; } catch { /* fall through */ }
  }
  await browser.tabs.create({ url, active: false });
}

async function openPopupFallback() {
  try { await (browser.action as any).openPopup?.(); } catch { /* not supported everywhere */ }
}

/** Register the ticket content script on a user-added host (e.g. self-hosted Jira). */
async function registerInstance(sourceId: string, host: string): Promise<{ ok: boolean; message: string }> {
  const origin = `https://${host}/*`;
  const granted = await browser.permissions.contains({ origins: [origin] });
  if (!granted) return { ok: false, message: `Permission for ${host} was not granted.` };
  const id = `t2t-${sourceId}-${host.replace(/[^a-z0-9]/gi, '_')}`;
  try {
    const existing = await browser.scripting.getRegisteredContentScripts({ ids: [id] });
    if (existing.length === 0) {
      await browser.scripting.registerContentScripts([{ id, matches: [origin], js: ['content-scripts/ticket.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
    }
  } catch (e) {
    return { ok: false, message: `Could not register on ${host}: ${(e as Error).message}` };
  }
  const all = await customInstances.getValue();
  const list = new Set(all[sourceId] ?? []);
  list.add(host);
  await customInstances.setValue({ ...all, [sourceId]: Array.from(list) });
  return { ok: true, message: `${host} added. Reload any open ${host} tabs.` };
}

async function reRegisterCustomInstances() {
  const all = await customInstances.getValue();
  for (const [sourceId, hosts] of Object.entries(all)) for (const host of hosts) await registerInstance(sourceId, host).catch(() => {});
}
