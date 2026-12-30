import { describe, expect, it } from 'vitest';
import { createRegistry } from '../src/index';

describe('createRegistry', () => {
  it('registers the Jira source', () => {
    expect(createRegistry().sources().map((source) => source.id)).toEqual(['jira']);
  });

  it('registers the OmniFocus sink', () => {
    expect(createRegistry().sinks().map((sink) => sink.id)).toEqual(['omnifocus']);
  });
});
