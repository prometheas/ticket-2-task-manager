import { expect, test } from 'vitest';

test('core resolves', async () => {
  await expect(import('@t2tm/core')).resolves.toBeDefined();
});
