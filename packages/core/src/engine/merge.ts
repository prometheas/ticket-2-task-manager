import type { Detected, TicketSource } from '../contracts/source';
import { TICKET_KEYS } from '../domain/ticket';
import type { Ticket } from '../domain/ticket';

export type Layers = { url: Ticket; dom?: Partial<Ticket>; api?: Partial<Ticket> };

export function ticketFromDetected(sourceId: string, d: Detected, now: Date): Ticket {
  return {
    source: sourceId,
    instance: d.instance,
    key: d.key,
    title: d.key,
    url: d.url,
    labels: [],
    fidelity: 'url',
    fetchedAt: now.toISOString(),
  };
}

/**
 * Field by field, api beats dom beats url; any defined value wins, empty ones
 * included. `fidelity` is the highest layer that supplied a title.
 */
export function mergeLayers({ url, dom, api }: Layers): Ticket {
  const ticket: Ticket = { ...url };
  for (const layer of [dom, api]) {
    for (const key of TICKET_KEYS) {
      if (key === 'fidelity' || key === 'fetchedAt') continue;
      const value = layer?.[key];
      if (value !== undefined) Object.assign(ticket, { [key]: value });
    }
  }
  ticket.fidelity = api?.title !== undefined ? 'api' : dom?.title !== undefined ? 'dom' : 'url';
  return ticket;
}

/**
 * Swallows deliberately: a broken scraper must degrade to the url layer, never
 * break the page.
 */
export function safeReadPage(
  source: TicketSource,
  detected: Detected,
  doc: Document,
): Partial<Ticket> {
  try {
    return source.page.readPage(detected, doc);
  } catch {
    return {};
  }
}
