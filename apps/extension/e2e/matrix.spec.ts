import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { launch, optionsUrl } from './fixtures';

// Both trackers to Apple Reminders over CalDAV. The demo gives both tickets the same title.
const ISSUE = '/octo/demo/issues/7';
const TICKET = '/browse/DEMO-42';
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

/** What the demo server stored in the Reminders list, oldest first, with folded lines joined. */
async function storedReminders(): Promise<string[]> {
  const listing = await page.request.get('/caldav/home/reminders/', {
    headers: { Authorization: `Basic ${btoa(`${EMAIL}:${PASSWORD}`)}` },
  });
  const { items } = (await listing.json()) as { items: { body: string }[] };
  return items.map(({ body }) => body.replaceAll('\r\n ', ''));
}

async function expectCreated() {
  await expect(panel().getByText('Created in Apple Reminders.', { exact: true })).toBeVisible();
}

async function sendToReminders(path: string) {
  await page.goto(path);
  await panel().getByRole('button', { name: /Send to Apple Reminders/ }).click();
  await expectCreated();
}

test('a GitHub issue is sent to Reminders', async () => {
  await sendToReminders(ISSUE);
  const stored = await storedReminders();
  expect(stored).toHaveLength(1);
  expect(stored[0]).toContain(`SUMMARY:octo/demo#7: ${TITLE}\r\n`);
  expect(stored[0]).toContain(`URL:http://localhost:4173${ISSUE}\r\n`);
  expect(stored[0]).toContain('X-T2TM-SOURCE:github\r\n');
  expect(stored[0]).toContain('X-T2TM-TICKET:octo/demo#7\r\n');
});

test('a Jira ticket is sent to the same Reminders account', async () => {
  // Through the editor: an edited draft must keep its origin stamp.
  await page.goto(TICKET);
  await panel().getByTitle('Review before sending').click();
  await panel().getByLabel('Task', { exact: true }).fill(`DEMO-42: ${TITLE} (edited)`);
  await panel().getByRole('button', { name: 'Send', exact: true }).click();
  await expectCreated();
  const stored = await storedReminders();
  expect(stored).toHaveLength(2);
  expect(stored[1]).toContain(`SUMMARY:DEMO-42: ${TITLE} (edited)\r\n`);
  expect(stored[1]).toContain(`URL:http://localhost:4173${TICKET}\r\n`);
  expect(stored[1]).toContain('X-T2TM-SOURCE:jira\r\n');
  expect(stored[1]).toContain('X-T2TM-TICKET:DEMO-42\r\n');
});
