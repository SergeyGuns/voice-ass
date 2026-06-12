// src/providers/openai-compatible.ts — Base OpenAI-compatible provider

import type { LLMProvider, ChatRequest, ChatChunk, ModelInfo } from './types.js';
import type { ProviderConfig } from '../core/models.js';
import { getLogger } from '../core/logger.js';

export class OpenAICompatibleProvider implements LLMProvider {
  readonly name: string;
  readonly models: string[];
  private baseURL: string;
  private apiKey: string;
  private defaultModel: string;
  private timeout: number;
  private maxRetries: number;

  constructor(config: ProviderConfig) {
    this.name = config.name;
    this.baseURL = config.baseURL.replace(/\/$/, '');
    this.apiKey = config.apiKey;
    this.models = config.models;
    this.defaultModel = config.defaultModel;
    this.timeout = config.timeout || 300000; // 5 min default
    this.maxRetries = config.maxRetries || 5;
  }

  async *chat(request: ChatRequest): AsyncGenerator<ChatChunk> {
    const model = request.model || this.defaultModel;
    const log = getLogger();

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);

        const response = await fetch(`${this.baseURL}/v1/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`,
            ...(this.name === 'openrouter' && {
              'HTTP-Referer': 'https://voice-ass.local',
              'X-Title': 'Voice Agent OS',
            }),
          },
          body: JSON.stringify({
            model,
            messages: request.messages,
            temperature: request.temperature ?? 0.7,
            max_tokens: request.maxTokens,
            tools: request.tools,
            stream: true,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        if (!response.body) {
          throw new Error('No response body');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data: ')) continue;
            const data = trimmed.slice(6);
            if (data === '[DONE]') {
              yield { type: 'done', reason: 'stop' };
              return;
            }

            try {
              const parsed = JSON.parse(data);
              const choice = parsed.choices?.[0];
              if (!choice) continue;

              if (choice.delta?.content) {
                yield { type: 'content', text: choice.delta.content };
              }

              if (choice.delta?.tool_calls) {
                for (const tc of choice.delta.tool_calls) {
                  if (tc.function?.name) {
                    yield {
                      type: 'tool-call',
                      id: tc.id,
                      name: tc.function.name,
                      args: tc.function.arguments || '',
                    };
                  }
                }
              }

              if (choice.finish_reason) {
                yield { type: 'done', reason: choice.finish_reason };
                return;
              }
            } catch {
              // Skip malformed JSON
            }
          }
        }

        yield { type: 'done', reason: 'stop' };
        return;

      } catch (error: any) {
        const isLast = attempt === this.maxRetries;
        const isModelUnloaded = error.message?.includes('Model is unloaded') ||
                                error.message?.includes('model_not_found');
        const isTimeout = error.name === 'AbortError';
        const is500 = error.message?.includes('500') || error.message?.includes('503');

        log.warn({
          provider: this.name,
          attempt: attempt + 1,
          maxRetries: this.maxRetries,
          error: error.message,
        }, 'LLM request failed');

        if (isModelUnloaded || isTimeout || is500) {
          if (!isLast) {
            const backoff = isModelUnloaded
              ? 10000 * (attempt + 1) // 10s, 20s, 30s, 40s
              : 1000 * Math.pow(2, attempt); // 1s, 2s, 4s, 8s
            await new Promise(r => setTimeout(r, backoff));
            continue;
          }
        }

        if (isLast) {
          yield {
            type: 'error',
            code: isTimeout ? 'TIMEOUT' : isModelUnloaded ? 'MODEL_UNLOADED' : 'REQUEST_FAILED',
            message: error.message,
          };
          return;
        }
      }
    }
  }

  async complete(request: ChatRequest): Promise<string> {
    let result = '';
    for await (const chunk of this.chat(request)) {
      if (chunk.type === 'content') {
        result += chunk.text;
      }
      if (chunk.type === 'error') {
        throw new Error(`${chunk.code}: ${chunk.message}`);
      }
    }
    return result;
  }

  async ping(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseURL}/v1/models`, {
        headers: { 'Authorization': `Bearer ${this.apiKey}` },
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  getModelInfo(model: string): ModelInfo | null {
    if (!this.models.includes(model)) return null;
    return {
      id: model,
      name: model,
      contextLength: 32768, // Default, override per provider
      pricing: { prompt: '0', completion: '0' },
    };
  }
}
