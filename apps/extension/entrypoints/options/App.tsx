import { useCallback, useState } from 'react';
import { Toast, type ToastState } from '@/components/Toast';
import { Accounts } from './Accounts';
import { Templates } from './Templates';

const TABS = ['Accounts', 'Templates'] as const;

export function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Accounts');
  const [toast, setToast] = useState<ToastState | null>(null);
  const dismiss = useCallback(() => setToast(null), []);
  return (
    <div className="stack" style={{ maxWidth: 760, margin: '0 auto', padding: '28px 20px 60px' }}>
      <h1>Ticket → Task</h1>
      <div className="tabs" role="tablist">
        {TABS.map((name) => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === name}
            className="tab"
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === 'Accounts' && <Accounts notify={setToast} />}
      {tab === 'Templates' && <Templates />}
      <Toast toast={toast} onDone={dismiss} />
    </div>
  );
}
