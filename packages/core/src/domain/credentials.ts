export type CredentialRef = string & { readonly __brand: 'CredentialRef' };

export interface CredentialStore {
  get(ref: CredentialRef): Promise<string | null>;
  set(value: string): Promise<CredentialRef>;
  delete(ref: CredentialRef): Promise<void>;
}

export class MemoryCredentialStore implements CredentialStore {
  private readonly values = new Map<string, string>();

  async get(ref: CredentialRef): Promise<string | null> {
    return this.values.get(ref) ?? null;
  }

  async set(value: string): Promise<CredentialRef> {
    const ref = crypto.randomUUID() as CredentialRef;
    this.values.set(ref, value);
    return ref;
  }

  async delete(ref: CredentialRef): Promise<void> {
    this.values.delete(ref);
  }
}
