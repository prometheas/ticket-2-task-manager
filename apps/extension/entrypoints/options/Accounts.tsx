import { useState } from 'react';
import { useStorage } from '@/hooks/useStorage';
import { registry } from '@/utils/registry';
import { sinkAccounts, templates, trackerAccounts } from '@/utils/storage';
import { AddSinkForm } from './accounts/AddSinkForm';
import { AddTrackerForm } from './accounts/AddTrackerForm';
import { request, type Notify } from './accounts/request';
import { SinkCard } from './accounts/SinkCard';
import { TrackerCard } from './accounts/TrackerCard';

export function Accounts({ notify }: { notify: Notify }) {
  // Read only: every account write goes through the background.
  const [trackers] = useStorage(trackerAccounts);
  const [sinks] = useStorage(sinkAccounts);
  const [tpls] = useStorage(templates);
  const [adding, setAdding] = useState<string | null>(null);
  // The inputs take their first value only, so wait for storage.
  if (!trackers || !sinks || !tpls) return null;

  return (
    <div className="stack" style={{ gap: 26 }}>
      <section className="stack">
        <div>
          <h2>Task apps</h2>
          <p className="small muted">
            Where tickets go. Add the same app twice for two accounts (e.g. work and personal).
          </p>
        </div>
        {sinks.length === 0 && (
          <div className="card empty">Nothing connected yet. Pick an app below.</div>
        )}
        {sinks.map((account) => (
          <SinkCard key={account.id} account={account} templates={tpls} notify={notify} />
        ))}
        <div className="row wrap">
          {registry.sinks().map((sink) => (
            <button key={sink.id} className="btn" onClick={() => setAdding(sink.id)}>
              Add {sink.name}
            </button>
          ))}
        </div>
        {adding && (
          <AddSinkForm
            key={adding}
            sinkId={adding}
            onCancel={() => setAdding(null)}
            onSave={async (account) => {
              const msg = { type: 'account:upsert', kind: 'sink', account } as const;
              if (!(await request(msg, notify))) return;
              setAdding(null);
              notify({ text: `${account.label} added.` });
            }}
          />
        )}
      </section>

      <section className="stack">
        <div>
          <h2>Ticket trackers</h2>
          <p className="small muted">
            Accounts appear here automatically the first time you open a ticket while signed in.
            Each site is its own account.
          </p>
        </div>
        {trackers.length === 0 && (
          <div className="card empty">
            No trackers seen yet. Open a ticket in your tracker while signed in.
          </div>
        )}
        {trackers.map((account) => (
          <TrackerCard
            key={account.id}
            account={account}
            sinks={sinks}
            templates={tpls}
            notify={notify}
          />
        ))}
        <AddTrackerForm notify={notify} />
      </section>
    </div>
  );
}
