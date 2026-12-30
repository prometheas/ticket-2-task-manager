import type { Detected, TicketSource } from '../contracts/source';

/** Sources are tried in order; the first to claim the URL wins. */
export function detect(
  sources: readonly TicketSource[],
  url: string,
  instancesBySource: Record<string, readonly string[]>,
): { source: TicketSource; detected: Detected } | null {
  for (const source of sources) {
    const detected = source.page.detect(url, instancesBySource[source.id] ?? []);
    if (detected) return { source, detected };
  }
  return null;
}
