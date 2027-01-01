import type { HostRule } from './contracts/hosts';
import type { TaskSink } from './contracts/sink';
import type { Detected, TicketSource } from './contracts/source';
import { detect } from './engine/detect';

type Kind = 'source' | 'sink';

export class DuplicateIdError extends Error {
  constructor(kind: Kind, id: string) {
    super(`Duplicate ${kind} id: ${id}`);
    this.name = 'DuplicateIdError';
  }
}

export class UnknownIdError extends Error {
  constructor(kind: Kind, id: string) {
    super(`Unknown ${kind} id: ${id}`);
    this.name = 'UnknownIdError';
  }
}

function add<T extends { id: string }>(map: Map<string, T>, kind: Kind, item: T): void {
  if (map.has(item.id)) throw new DuplicateIdError(kind, item.id);
  map.set(item.id, item);
}

function get<T>(map: Map<string, T>, kind: Kind, id: string): T {
  const item = map.get(id);
  if (!item) throw new UnknownIdError(kind, id);
  return item;
}

/** Providers registered by the host. Source registration order is detection priority. */
export class Registry {
  readonly #sources = new Map<string, TicketSource>();
  readonly #sinks = new Map<string, TaskSink>();

  addSource(source: TicketSource): this {
    add(this.#sources, 'source', source);
    return this;
  }

  addSink(sink: TaskSink): this {
    add(this.#sinks, 'sink', sink);
    return this;
  }

  source(id: string): TicketSource {
    return get(this.#sources, 'source', id);
  }

  sink(id: string): TaskSink {
    return get(this.#sinks, 'sink', id);
  }

  sources(): readonly TicketSource[] {
    return [...this.#sources.values()];
  }

  sinks(): readonly TaskSink[] {
    return [...this.#sinks.values()];
  }

  hostRules(): HostRule[] {
    return [...new Set(this.sources().flatMap((source) => source.hosts))];
  }

  /** Origins the extension needs permission for: what sources match plus what sinks fetch. */
  permissionRules(): HostRule[] {
    return [...new Set([...this.hostRules(), ...this.sinks().flatMap((sink) => sink.hosts ?? [])])];
  }

  detect(
    url: string,
    instancesBySource: Record<string, readonly string[]>,
  ): { source: TicketSource; detected: Detected } | null {
    return detect(this.sources(), url, instancesBySource);
  }
}
