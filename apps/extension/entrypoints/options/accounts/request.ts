import type { Msg, Reply } from '@t2tm/core';
import type { ToastState } from '@/components/Toast';
import { sendToBackground } from '@/utils/messaging';

export type Notify = (toast: ToastState) => void;

/** `sendToBackground` for a click or keystroke: a failure becomes a toast and `null`. */
export async function request<M extends Msg>(msg: M, notify: Notify): Promise<Reply<M> | null> {
  try {
    return await sendToBackground(msg);
  } catch (e) {
    notify({ text: e instanceof Error ? e.message : String(e), kind: 'error' });
    return null;
  }
}
