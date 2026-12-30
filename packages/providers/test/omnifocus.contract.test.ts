import type { SinkAccount } from '@t2tm/core';
import { sinkContract } from '@t2tm/core/testing';
import { omnifocus } from '../src/sinks/omnifocus';

function account(settings: Record<string, string>): SinkAccount {
  return {
    id: `omnifocus-${settings.channel}`,
    sinkId: 'omnifocus',
    label: `OmniFocus (${settings.channel})`,
    credentials: {},
    settings,
    defaults: {},
    createdAt: '2026-12-30T00:00:00.000Z',
  };
}

sinkContract(omnifocus, {
  accounts: [
    account({ channel: 'url' }),
    account({ channel: 'maildrop', maildrop: 'me.abc@sync.omnigroup.com' }),
  ],
});
