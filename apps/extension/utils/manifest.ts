import type { HostRule } from '@t2tm/core';
import type { UserManifest } from 'wxt';
import { registry } from './registry';

/** Manifest match patterns for the host rules. Match patterns cannot carry a port. */
export function manifestMatches(rules: readonly HostRule[]): string[] {
  return [...new Set(rules.map((rule) => rule.replace(/^([^:]+:\/\/[^/]+?):\d+(?=\/)/, '$1')))];
}

export const MATCHES: string[] = manifestMatches(registry.hostRules());
/** Host permissions: MATCHES plus sink origins, where no content script runs. */
export const PERMISSIONS: string[] = manifestMatches(registry.permissionRules());

/** The manifest for one build target. Only Firefox needs extra keys. */
export function buildManifest({ browser }: { browser: string; manifestVersion: 2 | 3 }): UserManifest {
  return {
    name: 'Ticket → Task',
    short_name: 'Ticket2Task',
    description: 'Send the ticket on this page to your task app.',
    permissions: ['storage'],
    host_permissions: PERMISSIONS,
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'ticket-2-task-manager@prometheas.github.io',
          strict_min_version: '128.0',
          // Nothing is sent to the developer; tokens stay in local storage.
          data_collection_permissions: { required: ['none'] },
        },
      },
    }),
  };
}
