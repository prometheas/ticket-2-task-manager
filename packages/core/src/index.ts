export type { AccountDefaults, SinkAccount, TrackerAccount } from './domain/account';
export { trackerAccountKey } from './domain/account';
export type { CredentialRef, CredentialStore } from './domain/credentials';
export { MemoryCredentialStore } from './domain/credentials';
export type { Identity } from './domain/identity';
export type { TaskDraft, TaskOrigin } from './domain/task';
export type { Fidelity, PriorityLevel, Ticket } from './domain/ticket';
export { TICKET_KEYS } from './domain/ticket';

export type { Option, SinkCapabilities, SourceCapabilities } from './contracts/capabilities';
export type { FieldSpec } from './contracts/fields';
export type { HostRule } from './contracts/hosts';
export { hostRuleForInstance, hostRuleMatches } from './contracts/hosts';
export type { Delivery, SendResult, VerifyResult } from './contracts/results';
export type { SinkContext, TaskSink } from './contracts/sink';
export type {
  ConnectorContext,
  Detected,
  SourceConnector,
  SourcePage,
  TicketSource,
} from './contracts/source';

export { parse } from './template/parse';
export { render } from './template/render';
export type { TemplateNode, TaskTemplate } from './template/types';
export { DEFAULT_TEMPLATE, TemplateError } from './template/types';
export { PLACEHOLDERS, ticketVars } from './template/vars';

export type { ResolvedDefaults } from './engine/defaults';
export { resolveDefaults } from './engine/defaults';
export { deliver, shapeDraft } from './engine/deliver';
export { detect } from './engine/detect';
export { buildDraft } from './engine/draft';
export type { Layers } from './engine/merge';
export { mergeLayers, safeReadPage, ticketFromDetected } from './engine/merge';
export type { Handlers, Msg, PageState, Reply } from './engine/protocol';
export { defineHandler, UnhandledMessageError } from './engine/protocol';

export { DuplicateIdError, Registry, UnknownIdError } from './registry';
