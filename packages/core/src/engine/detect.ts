import type { Detected, TicketSource } from '../contracts/source';

/** Sources are tried in order; the first to claim the URL wins. */
export function detect(
  sources: readonly TicketSource[],
  url: string,
  instancesBySource: Record<string, readonly string[]>,
): { source: TicketSource; detected: Detected } | null {
  for (const source of sources) {
    let detected: Detected | null;
    try {
      detected = source.page.detect(url, instancesBySource[source.id] ?? []);
    } catch {
      // As in `safeReadPage`: one provider's bug must not take down the others.
      detected = null;
    }
    if (detected) return { source, detected };
  }
  return null;
}
