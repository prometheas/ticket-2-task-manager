import type { Ticket, TrackerAccount } from '@t2tm/core';
import { registry } from '@/utils/registry';

export function TicketCard({ ticket, account, compact }: { ticket: Ticket; account?: TrackerAccount | null; compact?: boolean }) {
  const source = registry.source(ticket.sourceId);
  const fidelity = ticket.fidelity === 'api' ? { cls: 'badge-ok', text: 'full details' } : ticket.fidelity === 'dom' ? { cls: 'badge-warn', text: 'from page' } : { cls: 'badge-danger', text: 'URL only' };
  return (
    <div className="card stack-sm">
      <div className="row">
        <span className="glyph">{source.glyph}</span>
        <div className="grow">
          <div className="row">
            <a className="mono" href={ticket.url} target="_blank" rel="noreferrer">{ticket.key}</a>
            {ticket.status && <span className="badge">{ticket.status}</span>}
            {ticket.type && <span className="badge">{ticket.type}</span>}
            <span className={`badge ${fidelity.cls}`} title="How much of the ticket we could read">{fidelity.text}</span>
          </div>
          <div style={{ fontWeight: 600, marginTop: 2 }}>{ticket.title}</div>
        </div>
      </div>
      {!compact && (
        <div className="row wrap small muted">
          {ticket.assignee && <span className="row">{ticket.assignee.avatarUrl && <img className="avatar" src={ticket.assignee.avatarUrl} alt="" />}{ticket.assignee.name}</span>}
          {ticket.priority && <span>· {ticket.priority}</span>}
          {ticket.dueDate && <span>· due {ticket.dueDate}</span>}
          {ticket.labels.length > 0 && <span>· {ticket.labels.join(', ')}</span>}
        </div>
      )}
      {account && (
        <div className="small muted ellipsis">
          via {account.label}{account.identity ? ` as ${account.identity.name}` : ' (not signed in?)'}
        </div>
      )}
    </div>
  );
}
