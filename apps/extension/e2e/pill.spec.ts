import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const EXTENSION = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({}, testInfo) => {
  context = await chromium.launchPersistentContext('', {
    // The full Chromium build: the default headless shell cannot load extensions.
    channel: 'chromium',
    headless: true,
    baseURL: testInfo.project.use.baseURL,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
});

test.afterAll(async () => {
  await context?.close();
});

test.beforeEach(async () => {
  page = await context.newPage();
});

test.afterEach(async () => {
  await page.close();
});

const panel = () => page.locator('t2t-panel');

async function openPanel() {
  await page.goto('/browse/DEMO-42');
  await expect(panel()).toBeAttached();
  await expect(panel().getByRole('button', { name: /DEMO-42/ })).toBeVisible();
  await panel().getByTitle('Review before sending').click();
}

test('shows the pill and a review panel filled from the ticket', async () => {
  await openPanel();
  await expect(
    panel().getByText('Checkout button unresponsive on iOS Safari', { exact: true }),
  ).toBeVisible();
  await expect(panel().getByText('full details', { exact: true })).toBeVisible();
  await expect(panel().getByLabel('Task', { exact: true })).toHaveValue(
    'DEMO-42: Checkout button unresponsive on iOS Safari',
  );
});

test('asks for a task app when none is connected', async () => {
  await openPanel();
  await expect(panel().getByText('No task app connected yet.')).toBeVisible();
});

test('follows in-app navigation on the board', async () => {
  // The content script announces itself to the page once it starts. A click before then would
  // be picked up by its first read of the page, and the navigation handling would go untested.
  await page.addInitScript(() => {
    window.addEventListener('message', (event) => {
      if (String(event.data?.type).endsWith(':wxt:content-script-started')) {
        document.documentElement.dataset.extensionStarted = 'true';
      }
    });
  });
  await page.goto('/board');
  await expect(page.locator('html')).toHaveAttribute('data-extension-started', 'true');
  await expect(panel()).toHaveCount(0);
  // A full page load would drop this, and a fresh content script would show the right pill too.
  await page.evaluate(() => Object.assign(window, { noReload: true }));

  const card = (key: string) => page.getByRole('link', { name: new RegExp(`^${key}`) });
  const pill = panel().getByRole('button', { name: /DEMO-/ });

  await card('DEMO-7').click();
  await expect(page).toHaveURL('/board?selectedIssue=DEMO-7');
  await expect(pill).toContainText('DEMO-7', { timeout: 10_000 });

  await card('DEMO-42').click();
  await expect(pill).toContainText('DEMO-42', { timeout: 10_000 });
  await expect(pill).not.toContainText('DEMO-7');
  expect(await page.evaluate(() => 'noReload' in window)).toBe(true);
});
