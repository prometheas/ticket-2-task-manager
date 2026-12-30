import '@/assets/ui.css';
import './panel.css';
import ReactDOM from 'react-dom/client';
import type { Ticket, TrackerAccount } from '@t2tm/core';
import { browser, createShadowRootUi, defineContentScript, type ContentScriptContext } from '#imports';
import { onMessage, sendToBackground, type Msg, type PageState } from '@/utils/messaging';
import { registry } from '@/utils/registry';
import { customInstances } from '@/utils/storage';
import { ensureTrackerAccount } from '@/utils/engine';
import { Panel, type PanelApi } from './Panel';

type Listener = (s: PageState) => void;

export default defineContentScript({
  matches: ['https://*.atlassian.net/*', 'https://github.com/*', 'http://localhost/*', 'http://127.0.0.1/*'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',

  async main(ctx) {
    let state: PageState = { detected: null, ticket: null, trackerAccount: null, sourceId: null };
    const listeners = new Set<Listener>();
    const setState = (s: PageState) => { state = s; listeners.forEach((l) => l(s)); };
    let ui: Awaited<ReturnType<typeof mountPanel>> | null = null;
    const api: PanelApi = {
      subscribe(l) { listeners.add(l); l(state); return () => listeners.delete(l); },
      refresh: () => refresh(true),
      openSettings: () => { void sendToBackground({ type: 'settings:open' }); },
      tabId: undefined,
    };
    let panelControls: { quickSend: () => void; toggle: () => void } | null = null;

    async function refresh(force = false) {
      const url = location.href;
      const known = await customInstances.getValue();
      const hit = registry.detect(url, known);
      if (!hit) { setState({ detected: null, ticket: null, trackerAccount: null, sourceId: null }); ui?.remove(); ui = null; return; }
      if (!force && state.detected?.url === hit.detected.url && state.ticket) return;
      const sctx = { url, document, fetch: window.fetch.bind(window) };
      setState({ detected: hit.detected, ticket: null, trackerAccount: null, sourceId: hit.source.id });
      if (!ui) ui = await mountPanel(ctx, api, (c) => { panelControls = c; });
      const { account, discovered } = await ensureTrackerAccount(hit.source.id, hit.detected.instance, () => hit.source.identify?.(hit.detected.instance, sctx) ?? Promise.resolve(null));
      const ticket: Ticket = await hit.source.extract(hit.detected, { ...sctx, account });
      setState({ detected: hit.detected, ticket, trackerAccount: account as TrackerAccount, sourceId: hit.source.id, discovered });
    }

    onMessage(async (msg: Msg) => {
      switch (msg.type) {
        case 'page:state': return state;
        case 'page:openUrl': location.assign(msg.url); return { ok: true };
        case 'page:quickSend': panelControls?.quickSend(); return { ok: true };
        case 'page:togglePanel': panelControls?.toggle(); return { ok: true };
        default: return { ok: true };
      }
    });

    ctx.addEventListener(window, 'wxt:locationchange', () => { void refresh(); });
    // Jira renders the issue view late; retry extraction briefly for DOM fallbacks.
    await refresh();
    ctx.setTimeout(() => { if (state.ticket?.fidelity !== 'api') void refresh(true); }, 2500);
  },
});

async function mountPanel(ctx: ContentScriptContext, api: PanelApi, onControls: (c: { quickSend: () => void; toggle: () => void }) => void) {
  const ui = await createShadowRootUi(ctx, {
    name: 't2t-panel',
    position: 'inline',
    anchor: 'body',
    append: 'last',
    onMount(container) {
      const host = document.createElement('div');
      host.className = 't2t';
      container.append(host);
      const root = ReactDOM.createRoot(host);
      root.render(<Panel api={api} onControls={onControls} />);
      return root;
    },
    onRemove(root) { root?.unmount(); },
  });
  ui.mount();
  return ui;
}
