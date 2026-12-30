import { expect, it } from 'vitest';
import type { FieldSpec } from '../src/contracts/fields';

const REAL_LOOKING_SECRET = /^[A-Za-z0-9_-]{16,}$/;

/** The assertions sources and sinks share: the options UI renders both from their data alone. */
export function itIsRenderable(subject: { settings: FieldSpec[] }): void {
  it('has unique settings keys', () => {
    const keys = subject.settings.map((field) => field.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('has no secret placeholder that looks like a real value', () => {
    for (const field of subject.settings.filter((f) => f.kind === 'secret')) {
      expect(field.placeholder ?? '', field.key).not.toMatch(REAL_LOOKING_SECRET);
    }
  });

  it('is JSON-serialisable without its functions', () => {
    expect(() => JSON.stringify(subject, (_, v) => (typeof v === 'function' ? undefined : v))).not.toThrow();
  });
}

export function expectNoSecretSettings(
  fields: FieldSpec[],
  accounts: { id: string; settings: Record<string, string> }[],
): void {
  const secrets = fields.filter((f) => f.kind === 'secret').map((f) => f.key);
  for (const account of accounts) {
    const leaked = Object.keys(account.settings).filter((key) => secrets.includes(key));
    expect(leaked, account.id).toEqual([]);
  }
}
