import type { CredentialRef, SinkAccount } from '@t2tm/core';
import { sinkContract } from '@t2tm/core/testing';
import { appleReminders } from '../src/sinks/apple-reminders';
import { caldavServer } from './caldav-fixtures';

function account(overrides: Pick<SinkAccount, 'settings' | 'credentials'>): SinkAccount {
  return {
    id: `apple-reminders-${overrides.settings.channel}`,
    sinkId: 'apple-reminders',
    label: `Reminders (${overrides.settings.channel})`,
    defaults: {},
    createdAt: '2026-12-31T00:00:00.000Z',
    ...overrides,
  };
}

sinkContract(appleReminders, {
  accounts: [
    account({ settings: { channel: 'shortcut' }, credentials: {} }),
    account({
      settings: { channel: 'caldav', appleId: 'me@icloud.test' },
      credentials: { appPassword: 'cred_x' as CredentialRef },
    }),
  ],
  fetch: caldavServer().fetch,
});
