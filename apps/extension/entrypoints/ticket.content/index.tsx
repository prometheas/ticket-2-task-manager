import '@/assets/ui.css';
import './panel.css';
import { safeReadPage, ticketFromDetected, type PageState } from '@t2tm/core';
import ReactDOM from 'react-dom/client';
import { createShadowRootUi, defineContentScript, type ContentScriptContext } from '#imports';
import { MATCHES } from '@/utils/manifest';
import { onMessage, sendToBackground } from '@/utils/messaging';
import { shouldRefresh } from '@/utils/page-flow';
import { registry } from '@/utils/registry';
import { NO_TICKET, Panel, type PanelApi, type PanelState } from './Panel';

/** The page may still be rendering; read it once more. */
const LATE_RENDER_MS = 2500;

export default defineContentScript({
  matches: MATCHES,
  cssInjectionMode: 'ui',
  runAt: 'document_idle',

  async main(ctx) {
    let state = NO_TICKET;
    const listeners = new Set<(s: PanelState) => void>();
    const publish = (next: PanelState) => {
      state = next;
      listeners.forEach((listener) => listener(next));
    };
    const api: PanelApi = {
      subscribe(listener) {
        listeners.add(listener);
        listener(state);
        return () => listeners.delete(listener);
      },
      openSettings: () =>
        // Fails once the extension has been reloaded under this tab; nothing to do about it here.
        void sendToBackground({ type: 'settings:open' }).catch(() => {}),
    };

    let mounted: ReturnType<typeof mountPanel> | null = null;
    let latestRun = 0;

    /** `url` is passed in: during a navigation, `location` may still name the previous page. */
    async function refresh(url: string, cause: 'load' | 'navigation' | 'reread'): Promise<void> {
      // A later run, started by navigation, makes this one's results stale.
      const run = ++latestRun;
      const hit = registry.detect(url, {});
      if (!hit) {
        publish(NO_TICKET);
        void mounted?.then((ui) => ui.remove());
        mounted = null;
        return;
      }
      const { source, detected } = hit;
      const pending: PanelState = { ...NO_TICKET, detected, sourceId: source.id };
      // Re-reading the same ticket leaves what is on screen until there is something newer.
      if (state.detected?.url !== detected.url) publish(pending);
      await (mounted ??= mountPanel(ctx, api));
      // The navigation has not committed or rendered yet; read the page a task later.
      if (cause === 'navigation') await new Promise<void>((done) => ctx.setTimeout(done, 0));
      if (run !== latestRun) return;
      const page = safeReadPage(source, detected, document);

      const next: PanelState = {
        ...pending,
        ticket: ticketFromDetected(source.id, detected, new Date()),
      };
      try {
        next.ticket = await sendToBackground({
          type: 'ticket:resolve',
          sourceId: source.id,
          detected,
          page,
        });
        const { account, discovered } = await sendToBackground({
          type: 'account:ensure',
          sourceId: source.id,
          instance: detected.instance,
        });
        next.trackerAccount = account;
        next.discovered = discovered;
      } catch (e) {
        next.error = e instanceof Error ? e.message : String(e);
      }
      if (run !== latestRun) return;
      publish(next);

      // After a navigation the first read can still show the previous ticket, so always re-read.
      if (cause === 'navigation' || (cause === 'load' && next.ticket?.fidelity === 'url')) {
        ctx.setTimeout(() => {
          if (run === latestRun) void refresh(url, 'reread');
        }, LATE_RENDER_MS);
      }
    }

    onMessage(async (msg) => {
      if (msg.type !== 'page:state') return { ok: true };
      const { detected, ticket, trackerAccount, sourceId } = state;
      const trackerAccountId = trackerAccount?.id ?? null;
      return { detected, ticket, trackerAccountId, sourceId } satisfies PageState;
    });

    // Fires before the new URL is committed, so only the event knows where we are going.
    ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => {
      // Handing a task to an app's URL scheme fires this too, and the page stays.
      if (newUrl.protocol !== 'https:' && newUrl.protocol !== 'http:') return;
      const next = registry.detect(newUrl.href, {})?.detected ?? null;
      // Leaving a ticket refreshes too, to take the panel down.
      if (!next || shouldRefresh(state.detected, next)) void refresh(newUrl.href, 'navigation');
    });
    await refresh(location.href, 'load');
  },
});

async function mountPanel(ctx: ContentScriptContext, api: PanelApi) {
  const ui = await createShadowRootUi(ctx, {
    name: 't2t-panel',
    position: 'inline',
    anchor: 'body',
    append: 'last',
    // Typing in the panel must not set off the page's keyboard shortcuts.
    isolateEvents: true,
    onMount(container) {
      const host = document.createElement('div');
      host.className = 't2t';
      container.append(host);
      const root = ReactDOM.createRoot(host);
      root.render(<Panel api={api} />);
      return root;
    },
    onRemove: (root) => root?.unmount(),
  });
  ui.mount();
  return ui;
}
