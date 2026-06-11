// src/agents/types.ts — Agent interfaces and types

import type { Session, Request, Result, AgentContext, SkillRef, MemoryFragment, TokenUsage } from '../core/models.js';
import type { VoiceAgentEvent } from '../core/events.js';

export interface Agent {
  readonly name: string;
  readonly description: string;
  readonly capabilities: string[];

  execute(input: AgentInput): AsyncGenerator<AgentEvent>;
  stop(): Promise<void>;
  health(): Promise<HealthStatus>;
}

export interface AgentInput {
  taskId: string;
  task: string;
  context: AgentContext;
  sessionId: string;
}

export type AgentEvent =
  | { type: 'thinking'; content: string }
  | { type: 'action'; action: string; params: Record<string, unknown> }
  | { type: 'tool-call'; tool: string; args: unknown }
  | { type: 'tool-result'; tool: string; result: unknown }
  | { type: 'result'; output: unknown }
  | { type: 'error'; code: string; message: string; recoverable: boolean }
  | { type: 'done' }
  | { type: 'needs-human' };

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  message?: string;
  lastCheck: Date;
}

export interface AgentRegistry {
  register(agent: Agent): void;
  get(name: string): Agent | undefined;
  list(): Agent[];
  findByCapability(capability: string): Agent[];
}
