import { useId, useRef, useState, type FormEvent } from 'react';
import { instanceAllowed, normalizeInstance } from '@/utils/account-form';
import { registry } from '@/utils/registry';
import { request, type Notify } from './request';

/** The host rules worth showing: all but the demo server's. */
function remoteRules(rules: readonly string[]): string[] {
  return rules.filter((rule) => !/localhost|127\.0\.0\.1/.test(rule));
}

/** `https://*.atlassian.net/*` as `*.atlassian.net`. */
function exampleHost(rules: readonly string[]): string | undefined {
  return remoteRules(rules)[0]?.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

/** Adds a site before any ticket on it has been opened. */
export function AddTrackerForm({ notify }: { notify: Notify }) {
  const id = useId();
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [host, setHost] = useState('');
  // Adding asks the tracker who is signed in, which can take a while.
  const [busy, setBusy] = useState(false);

  // Counts opens and cancels, to tell whether the form that was submitted is still up.
  const form = useRef(0);

  function open(next: string | null) {
    form.current += 1;
    setSourceId(next);
    setHost('');
  }

  async function add(e: FormEvent, sourceId: string) {
    e.preventDefault();
    const instance = normalizeInstance(host);
    if (!instance) return notify({ text: 'Enter a site address.', kind: 'error' });
    const source = registry.source(sourceId);
    if (!instanceAllowed(instance, source.hosts)) {
      return notify({
        text: `${source.name} sites must match ${remoteRules(source.hosts).join(', ')}.`,
        kind: 'error',
      });
    }
    setBusy(true);
    const submitted = form.current;
    const reply = await request({ type: 'account:ensure', sourceId, instance }, notify);
    setBusy(false);
    if (!reply) return;
    const { label, identity } = reply.account;
    notify({ text: identity ? `Added ${label}` : `Added ${label}. Not signed in there yet.` });
    if (form.current === submitted) open(null);
  }

  return (
    <>
      <div className="row wrap">
        {registry.sources().map((source) => (
          <button key={source.id} className="btn" onClick={() => open(source.id)}>
            Add {source.name} site
          </button>
        ))}
      </div>
      {sourceId && (
        <form
          className="card stack"
          style={{ borderColor: 'var(--accent)' }}
          onSubmit={(e) => void add(e, sourceId)}
        >
          <h2>New {registry.source(sourceId).name} site</h2>
          <div className="field">
            <label htmlFor={id}>Site address</label>
            <input
              id={id}
              className="input"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              autoFocus
            />
            <span className="small muted">e.g. {exampleHost(registry.source(sourceId).hosts)}</span>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => open(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Add
            </button>
          </div>
        </form>
      )}
    </>
  );
}
