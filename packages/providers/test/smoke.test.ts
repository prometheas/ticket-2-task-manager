import { describe, expect, it } from 'vitest';
import { createRegistry } from '../src/index';

describe('createRegistry', () => {
  it('registers the Jira and GitHub sources', () => {
    expect(createRegistry().sources().map((source) => source.id)).toEqual(['jira', 'github']);
  });

  it('registers the OmniFocus and Apple Reminders sinks', () => {
    expect(createRegistry().sinks().map((sink) => sink.id)).toEqual(['omnifocus', 'apple-reminders']);
  });
});
