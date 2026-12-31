import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { launch, optionsUrl } from './fixtures';

// The second of each provider kind: a GitHub issue page to Apple Reminders over CalDAV.
const ISSUE = '/octo/demo/issues/7';
const TITLE = 'Checkout button unresponsive on iOS Safari';
const EMAIL = 'demo@example.com';
const PASSWORD = 'app-pass-1234';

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

const panel = () => page.locator('t2t-panel');

test('a GitHub issue gets a pill and a panel filled from the API', async () => {
  await page.goto(ISSUE);
  await expect(panel().getByRole('button', { name: /octo\/demo#7/ })).toBeVisible();
  await panel().getByTitle('Review before sending').click();
  await expect(panel().getByText(TITLE, { exact: true })).toBeVisible();
  await expect(panel().getByText('full details', { exact: true })).toBeVisible();
});

test('a Reminders account on CalDAV finds the reminder lists', async () => {
  await page.goto(options);
  await page.getByRole('button', { name: 'Add Apple Reminders' }).click();
  await page.getByLabel('Delivery').selectOption('caldav');
  await page.getByLabel('CalDAV server').fill('http://localhost:4173/caldav/');
  await page.getByLabel('Apple Account email').fill(EMAIL);
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  const account = page
    .locator('.card')
    .filter({ has: page.getByRole('button', { name: 'Test' }) });
  await account.getByRole('button', { name: 'Edit' }).click();
  await account.getByRole('button', { name: 'Set', exact: true }).click();
  await account.getByLabel('App-specific password').fill(PASSWORD);
  await account.getByRole('button', { name: 'Save' }).click();
  await expect(account.getByText('Set', { exact: true })).toBeVisible();

  await account.getByRole('button', { name: 'Test' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Found 2 reminder lists: Reminders, Work.',
  );
});

test('a GitHub issue is sent to Reminders', async () => {
  await page.goto(ISSUE);
  await panel().getByRole('button', { name: /Send to Apple Reminders/ }).click();
  await expect(panel().getByText('Created in Apple Reminders.', { exact: true })).toBeVisible();

  const listing = await page.request.get('/caldav/home/reminders/', {
    headers: { Authorization: `Basic ${btoa(`${EMAIL}:${PASSWORD}`)}` },
  });
  const { items } = (await listing.json()) as { items: { body: string }[] };
  expect(items).toHaveLength(1);
  // Long iCalendar lines are folded.
  const body = items[0]!.body.replaceAll('\r\n ', '');
  expect(body).toContain(`SUMMARY:octo/demo#7: ${TITLE}\r\n`);
  expect(body).toContain(`URL:http://localhost:4173${ISSUE}\r\n`);
});
