// src/providers/router.ts — LLM provider router with fallback and circuit breaker

import type { LLMProvider, ChatRequest, ChatChunk, ModelInfo } from './types.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';

interface CircuitState {
  failures: number;
  lastFailure: number;
  state: 'closed' | 'open' | 'half-open';
}

const FAILURE_THRESHOLD = 3;
const CIRCUIT_COOLDOWN = 60_000; // 60s

export class LLMRouter implements LLMProvider {
  readonly name = 'router';
  readonly models: string[] = [];
  private providers: LLMProvider[] = [];
  private circuits = new Map<string, CircuitState>();
  private currentIndex = 0;

  register(provider: LLMProvider): void {
    this.providers.push(provider);
    this.models.push(...provider.models);
    this.circuits.set(provider.name, { failures: 0, lastFailure: 0, state: 'closed' });
    getLogger().info({ provider: provider.name }, 'LLM provider registered');
  }

  async ping(): Promise<boolean> {
    const results = await Promise.all(this.providers.map(p => p.ping()));
    return results.some(r => r);
  }

  getModelInfo(model: string): ModelInfo | null {
    for (const p of this.providers) {
      const info = p.getModelInfo(model);
      if (info) return info;
    }
    return null;
  }

  getActiveProviders(): LLMProvider[] {
    return this.providers.filter(p => {
      const circuit = this.circuits.get(p.name);
      if (!circuit) return true;

      if (circuit.state === 'open') {
        const elapsed = Date.now() - circuit.lastFailure;
        if (elapsed > CIRCUIT_COOLDOWN) {
          circuit.state = 'half-open';
          getLogger().info({ provider: p.name }, 'Circuit breaker half-open');
          return true;
        }
        return false;
      }

      return true;
    });
  }

  async *chat(request: ChatRequest): AsyncGenerator<ChatChunk> {
    const active = this.getActiveProviders();
    if (active.length === 0) {
      yield { type: 'error', code: 'ALL_PROVIDERS_FAILED', message: 'No active LLM providers' };
      return;
    }

    for (const provider of active) {
      getLogger().debug({ provider: provider.name }, 'Trying provider');

      try {
        let hasContent = false;
        for await (const chunk of provider.chat(request)) {
          if (chunk.type === 'content') hasContent = true;
          if (chunk.type === 'error') {
            this.recordFailure(provider.name);
            router.emit('core:llm:error', 'LLMRouter', request.messages[0]?.content?.slice(0, 20) || 'unknown', {
              provider: provider.name,
              code: chunk.code,
              message: chunk.message,
            });
            // Try next provider
            break;
          }
          yield chunk;
          if (chunk.type === 'done') {
            this.recordSuccess(provider.name);
            return;
          }
        }
        if (hasContent) return;
      } catch (error: any) {
        this.recordFailure(provider.name);
        router.emit('core:llm:error', 'LLMRouter', 'request', {
          provider: provider.name,
          error: error.message,
        });
      }

      // Fallback to next provider
      router.emit('core:llm:fallback', 'LLMRouter', 'request', {
        from: provider.name,
        to: active[active.indexOf(provider) + 1]?.name || 'none',
      });
    }

    yield { type: 'error', code: 'ALL_PROVIDERS_FAILED', message: 'All providers exhausted' };
  }

  async complete(request: ChatRequest): Promise<string> {
    let result = '';
    for await (const chunk of this.chat(request)) {
      if (chunk.type === 'content') result += chunk.text;
      if (chunk.type === 'error') throw new Error(`${chunk.code}: ${chunk.message}`);
    }
    return result;
  }

  private recordFailure(name: string): void {
    const circuit = this.circuits.get(name);
    if (!circuit) return;

    circuit.failures++;
    circuit.lastFailure = Date.now();

    if (circuit.failures >= FAILURE_THRESHOLD) {
      circuit.state = 'open';
      getLogger().warn({ provider: name, failures: circuit.failures }, 'Circuit breaker opened');
    }
  }

  private recordSuccess(name: string): void {
    const circuit = this.circuits.get(name);
    if (!circuit) return;

    circuit.failures = 0;
    circuit.state = 'closed';
  }

  getProviderNames(): string[] {
    return this.providers.map(p => p.name);
  }
}
