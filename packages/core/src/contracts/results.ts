export type Delivery = 'api' | 'url-scheme' | 'mail';

export type SendResult =
  | { kind: 'created'; url?: string; id?: string }
  | { kind: 'open-url'; url: string }
  | { kind: 'error'; message: string; retryable: boolean };

export interface VerifyResult {
  ok: boolean;
  message: string;
}
