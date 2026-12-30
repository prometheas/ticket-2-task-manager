import { useEffect } from 'react';

export interface ToastState {
  text: string;
  kind?: 'ok' | 'error';
}

interface Props {
  toast: ToastState | null;
  onDone(): void;
}

export function Toast({ toast, onDone }: Props) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onDone, 4500);
    return () => clearTimeout(timer);
  }, [toast, onDone]);
  if (!toast) return null;
  return (
    <div className={`toast ${toast.kind === 'error' ? 'toast-error' : ''}`} role="status">
      <span>{toast.text}</span>
      <button
        className="btn btn-ghost btn-sm"
        style={{ color: 'inherit' }}
        aria-label="Dismiss"
        onClick={onDone}
      >
        ✕
      </button>
    </div>
  );
}
