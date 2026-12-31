import { defineHandler, type Msg } from '@t2tm/core';
import { browser, defineBackground } from '#imports';
import { LocalCredentialStore } from '../utils/credentials';
import { createHandlers } from '../utils/handlers';
import { isExtensionSender, onMessage } from '../utils/messaging';
import { registry } from '../utils/registry';

/** Messages that change accounts or secrets; only extension pages may send them. */
const PRIVILEGED = new Set<Msg['type']>(['account:secret', 'account:upsert', 'account:remove']);

export default defineBackground(() => {
  const handle = defineHandler(
    createHandlers({
      registry,
      fetch: globalThis.fetch.bind(globalThis),
      openOptionsPage: () => browser.runtime.openOptionsPage(),
      now: () => new Date(),
      credentials: new LocalCredentialStore(),
    }),
  );
  onMessage(async (msg, sender) => {
    if (PRIVILEGED.has(msg.type) && !isExtensionSender(sender, browser.runtime.getURL('/'))) {
      throw new Error('Not allowed from this sender.');
    }
    return handle(msg);
  });
});
