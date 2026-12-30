import { describe, expect, it } from 'vitest';
import { createRegistry } from '../src/index';

describe('createRegistry', () => {
  it('starts with no sources', () => {
    expect(createRegistry().sources()).toHaveLength(0);
  });
});
