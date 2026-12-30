import type { HostRule } from '@t2tm/core';
import { registry } from './registry';

/** Manifest match patterns for the host rules. Match patterns cannot carry a port. */
export function manifestMatches(rules: readonly HostRule[]): string[] {
  return [...new Set(rules.map((rule) => rule.replace(/^([^:]+:\/\/[^/]+?):\d+(?=\/)/, '$1')))];
}

export const MATCHES: string[] = manifestMatches(registry.hostRules());
