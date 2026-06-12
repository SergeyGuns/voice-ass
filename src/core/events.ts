// src/core/events.ts — Event types and taxonomy

export type EventType =
  // Voice
  | 'voice:input:ready'
  | 'voice:input:transcribed'
  | 'voice:output:start'
  | 'voice:output:chunk'
  | 'voice:output:end'
  | 'voice:interrupt'
  // Core
  | 'core:orchestrator:route'
  | 'core:orchestrator:plan'
  | 'core:orchestrator:execute'
  | 'core:orchestrator:done'
  | 'core:orchestrator:error'
  | 'core:llm:request'
  | 'core:llm:response'
  | 'core:llm:stream'
  | 'core:llm:error'
  | 'core:llm:fallback'
  // Agents
  | 'agent:register'
  | 'agent:start'
  | 'agent:progress'
  | 'agent:result'
  | 'agent:error'
  | 'agent:done'
  | 'agent:stop'
  | 'agent:needs-human'
  // Agent-specific
  | 'agent:os:command'
  | 'agent:os:result'
  | 'agent:web:navigate'
  | 'agent:web:action'
  | 'agent:web:extract'
  | 'agent:info:query'
  | 'agent:info:response'
  | 'agent:error:handle'
  | 'agent:error:recovered'
  | 'agent:error:fatal'
  // Memory
  | 'memory:session:load'
  | 'memory:session:save'
  | 'memory:session:create'
  | 'memory:longterm:search'
  | 'memory:longterm:read'
  | 'memory:longterm:append'
  | 'memory:longterm:consolidate'
  | 'memory:index:update'
  // Skills
  | 'skills:registry:list'
  | 'skills:registry:register'
  | 'skills:load'
  | 'skills:loaded'
  | 'skills:match'
  | 'skills:match:result'
  // Session
  | 'session:create'
  | 'session:destroy'
  | 'session:activate'
  | 'session:context:update'
  | 'session:timeout'
  // Error
  | 'error:detected'
  | 'error:handled'
  | 'error:unhandled'
  | 'error:retry'
  | 'error:circuit:open'
  | 'error:circuit:close'
  // UI
  | 'ui:message:in'
  | 'ui:message:out'
  | 'ui:voice:start'
  | 'ui:voice:stop'
  | 'ui:status:update'
  | 'ui:error:show'
  | 'ui:settings:change'
  // LLM UI events
  | 'ui:llm:model:changed'
  | 'ui:llm:provider:added'
  | 'ui:llm:provider:removed'
  | 'ui:llm:settings:opened'
  | 'ui:llm:settings:closed'
  // Audio
  | 'ui:audio:input:changed'
  | 'ui:audio:output:changed'
  | 'ui:audio:devices:refreshed'
  // Log
  | 'log:level:set'
  | 'log:flush'
  | 'log:debug:data';

export interface VoiceAgentEvent<
  T extends EventType = EventType,
  P extends Record<string, unknown> = Record<string, unknown>
> {
  id: string;
  type: T;
  timestamp: Date;
  source: string;
  sessionId: string;
  payload: P;
  trace: {
    correlationId: string;
    parentEventId?: string;
    depth: number;
  };
}

export const EVENT_CATEGORIES = {
  voice: 'voice',
  core: 'core',
  agent: 'agent',
  memory: 'memory',
  skills: 'skills',
  session: 'session',
  error: 'error',
  ui: 'ui',
  log: 'log',
} as const;
