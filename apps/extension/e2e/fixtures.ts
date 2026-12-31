import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const EXTENSION = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));

/** A fresh profile with the built extension loaded. Closing the context tears it all down. */
export async function launch(
  baseURL: string | undefined,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await chromium.launchPersistentContext('', {
    // The full Chromium build: the default headless shell cannot load extensions.
    channel: 'chromium',
    headless: true,
    baseURL,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  return { context, page: context.pages()[0] ?? (await context.newPage()) };
}

/** The extension id is only known at run time: it is the host of its service worker. */
export async function optionsUrl(context: BrowserContext): Promise<string> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return `chrome-extension://${new URL(worker.url()).host}/options.html`;
}
