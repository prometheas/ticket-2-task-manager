import { useEffect } from 'react';

export interface ToastState { text: string; kind?: 'ok' | 'error'; href?: string; linkText?: string }

export function Toast({ toast, onDone, ms = 4500 }: { toast: ToastState | null; onDone: () => void; ms?: number }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDone, ms);
    return () => clearTimeout(t);
  }, [toast, onDone, ms]);
  if (!toast) return null;
  return (
    <div className={`toast ${toast.kind === 'error' ? 'toast-error' : ''}`} role="status">
      <span>{toast.text}</span>
      {toast.href && <a href={toast.href} target="_blank" rel="noreferrer">{toast.linkText ?? 'Open'}</a>}
      <button className="btn btn-ghost btn-sm" style={{ color: 'inherit' }} onClick={onDone}>✕</button>
    </div>
  );
}
