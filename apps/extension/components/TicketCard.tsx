import type { Fidelity, Ticket, TrackerAccount } from '@t2tm/core';

const FIDELITY: Record<Fidelity, { badge: string; text: string }> = {
  api: { badge: 'badge-ok', text: 'full details' },
  dom: { badge: 'badge-warn', text: 'from page' },
  url: { badge: 'badge-danger', text: 'URL only' },
};

export function TicketCard({ ticket, account }: { ticket: Ticket; account: TrackerAccount | null }) {
  const fidelity = FIDELITY[ticket.fidelity];
  return (
    <div className="card stack-sm">
      <div className="row wrap">
        <a className="mono" href={ticket.url} target="_blank" rel="noreferrer">
          {ticket.key}
        </a>
        {ticket.status && <span className="badge">{ticket.status}</span>}
        {ticket.type && <span className="badge">{ticket.type}</span>}
        <span className={`badge ${fidelity.badge}`} title="How much of the ticket we could read">
          {fidelity.text}
        </span>
      </div>
      <strong>{ticket.title}</strong>
      {account && (
        <div className="small muted ellipsis">
          via {account.label}
          {account.identity && ` as ${account.identity.name}`}
        </div>
      )}
    </div>
  );
}
