import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { launch, optionsUrl } from './fixtures';

// The demo server answers on both, and the extension counts them as two Jira sites.
const FIRST = 'localhost:4173';
const SECOND = '127.0.0.1:4173';
const TOKEN = 's3cr3t-token-xyz';

// Each test starts from the accounts the one before it left in the extension's storage.
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let options: string;
let page: Page;

test.beforeAll(async ({}, testInfo) => {
  ({ context } = await launch(testInfo.project.use.baseURL));
  options = await optionsUrl(context);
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

const trackers = () =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: 'Ticket trackers' }) });
const cards = () => trackers().locator('.card').filter({ has: page.locator('.badge.mono') });
const card = (instance: string) =>
  cards().filter({ has: page.getByText(instance, { exact: true }) });

test('two demo sites become two Jira accounts', async () => {
  // The pill renders only after `account:ensure` resolved, so once both pills are up
  // both accounts are stored.
  const other = await context.newPage();
  const settings = await context.newPage();
  try {
    for (const [tab, url] of [
      [page, '/browse/DEMO-42'],
      [other, `http://${SECOND}/browse/DEMO-42`],
    ] as const) {
      await tab.goto(url);
      await expect(tab.locator('t2t-panel').getByRole('button', { name: /DEMO-42/ })).toBeVisible();
    }

    await settings.goto(options);
    await expect(settings.locator('.badge.mono')).toHaveCount(2);
    await expect(settings.getByText(FIRST, { exact: true })).toBeVisible();
    await expect(settings.getByText(SECOND, { exact: true })).toBeVisible();
  } finally {
    await settings.close();
    await other.close();
  }
});

test('forget removes an account', async () => {
  await page.goto(options);
  await expect(cards()).toHaveCount(2);

  await card(SECOND).getByRole('button', { name: 'Edit' }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await card(SECOND).getByRole('button', { name: 'Forget' }).click();

  await expect(cards()).toHaveCount(1);
  await expect(card(FIRST)).toBeVisible();
  await page.reload();
  await expect(cards()).toHaveCount(1);
  await expect(card(SECOND)).toHaveCount(0);
});

test('a site can be added by host', async () => {
  await page.goto(options);
  await expect(cards()).toHaveCount(1);

  await page.getByRole('button', { name: 'Add Jira site' }).click();
  await page.getByLabel('Site address').fill(SECOND);
  await page.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(page.getByRole('status')).toContainText(`Added Jira · ${SECOND}`);
  await expect(cards()).toHaveCount(2);
  await expect(card(SECOND)).toContainText('Demo User · demo@example.com');
  await expect(page.getByLabel('Site address')).toHaveCount(0);
});

test('an API token is stored as a secret', async () => {
  await page.goto(options);
  const account = card(FIRST);
  await account.getByRole('button', { name: 'Edit' }).click();
  await expect(account.getByText('Not set', { exact: true })).toBeVisible();

  await account.getByRole('button', { name: 'Set', exact: true }).click();
  await account.getByLabel('API token').fill(TOKEN);
  await account.getByRole('button', { name: 'Save' }).click();

  const badge = account.locator('.badge:not(.mono)');
  await expect(badge).toHaveText('Set');
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  expect(await page.content()).not.toContain(TOKEN);

  // Stored, not just shown as stored, and a fresh page never gets the value back.
  await page.reload();
  await card(FIRST).getByRole('button', { name: 'Edit' }).click();
  await expect(badge).toHaveText('Set');
  await expect(card(FIRST).getByRole('button', { name: 'Replace' })).toBeVisible();
  expect(await page.content()).not.toContain(TOKEN);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
});

test('a GitHub site added without a token says its identity is not known', async () => {
  await page.goto(options);
  await page.getByRole('button', { name: 'Add GitHub site' }).click();
  await page.getByLabel('Site address').fill(FIRST);
  await page.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(page.getByRole('status')).toContainText(
    `Added GitHub · ${FIRST}. Identity not known yet.`,
  );
  await expect(cards().filter({ hasText: 'GitHub' })).toContainText(
    'Identity not known when last seen',
  );
});
