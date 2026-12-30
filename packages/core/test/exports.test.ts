import * as core from '@t2tm/core';
import { describe, expect, test } from 'vitest';

const VALUES = [
  'DEFAULT_TEMPLATE',
  'PLACEHOLDERS',
  'TICKET_KEYS',
  'render',
  'parse',
  'ticketVars',
  'trackerAccountKey',
  'MemoryCredentialStore',
  'Registry',
  'detect',
  'ticketFromDetected',
  'mergeLayers',
  'safeReadPage',
  'resolveDefaults',
  'buildDraft',
  'shapeDraft',
  'deliver',
  'defineHandler',
  'hostRuleMatches',
  'hostRuleForInstance',
  'DuplicateIdError',
  'UnknownIdError',
  'TemplateError',
  'UnhandledMessageError',
];

describe('public surface', () => {
  test.each(VALUES)('exports %s', (name) => {
    expect((core as Record<string, unknown>)[name]).toBeDefined();
  });

  test('exports nothing from testing/', () => {
    expect(core).not.toHaveProperty('sourceContract');
    expect(core).not.toHaveProperty('sinkContract');
  });

  test('deliver is callable', () => {
    expect(typeof core.deliver).toBe('function');
  });
});
