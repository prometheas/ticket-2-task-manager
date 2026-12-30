import { defineHandler } from '@t2tm/core';
import { browser, defineBackground } from '#imports';
import { createHandlers } from '../utils/handlers';
import { onMessage } from '../utils/messaging';
import { registry } from '../utils/registry';

export default defineBackground(() => {
  const handle = defineHandler(
    createHandlers({
      registry,
      fetch: globalThis.fetch.bind(globalThis),
      openOptionsPage: () => browser.runtime.openOptionsPage(),
      now: () => new Date(),
    }),
  );
  onMessage((msg) => handle(msg));
});
