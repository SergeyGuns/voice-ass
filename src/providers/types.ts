// src/providers/types.ts — LLM provider interfaces

import type { ProviderConfig as _ProviderConfig } from '../core/models.js';
export type ProviderConfig = _ProviderConfig;

export interface LLMProvider {
  readonly name: string;
  models: string[];

  chat(request: ChatRequest): AsyncGenerator<ChatChunk>;
  complete(request: ChatRequest): Promise<string>;
  ping(): Promise<boolean>;
  getModelInfo(model: string): ModelInfo | null;
}

export interface ChatRequest {
  model: string;
  messages: Message[];
  temperature?: number;
  maxTokens?: number;
  tools?: Tool[];
  signal?: AbortSignal;
}

export interface Message {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
}

export interface Tool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export type ChatChunk =
  | { type: 'content'; text: string }
  | { type: 'tool-call'; id: string; name: string; args: string }
  | { type: 'done'; reason: 'stop' | 'length' | 'tool_calls' }
  | { type: 'error'; code: string; message: string };

export interface ModelInfo {
  id: string;
  name: string;
  contextLength: number;
  pricing: { prompt: string; completion: string };
}
