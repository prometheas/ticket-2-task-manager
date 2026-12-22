import type { DetectedTicket, TaskSink, TicketSource } from './contracts';

export class Registry {
  readonly sources = new Map<string, TicketSource>();
  readonly sinks = new Map<string, TaskSink>();

  addSource(s: TicketSource) { this.sources.set(s.id, s); return this; }
  addSink(s: TaskSink) { this.sinks.set(s.id, s); return this; }

  source(id: string): TicketSource {
    const s = this.sources.get(id);
    if (!s) throw new Error(`Unknown source: ${id}`);
    return s;
  }
  sink(id: string): TaskSink {
    const s = this.sinks.get(id);
    if (!s) throw new Error(`Unknown sink: ${id}`);
    return s;
  }

  /** First source that claims the URL wins. */
  detect(url: string, knownInstancesBySource: Record<string, string[]>): { source: TicketSource; detected: DetectedTicket } | null {
    for (const source of this.sources.values()) {
      const detected = source.detect(url, knownInstancesBySource[source.id] ?? []);
      if (detected) return { source, detected };
    }
    return null;
  }

  allMatches(): string[] {
    return Array.from(new Set(Array.from(this.sources.values()).flatMap((s) => s.matches)));
  }
}
