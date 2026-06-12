// src/providers/router.ts — LLM provider router with fallback and circuit breaker

import type { LLMProvider, ChatRequest, ChatChunk, ModelInfo, ProviderConfig } from './types.js';
import { OpenAICompatibleProvider } from './openai-compatible.js';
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
  models: string[] = [];
  private providers: LLMProvider[] = [];
  private providerConfigs: ProviderConfig[] = [];
  private circuits = new Map<string, CircuitState>();
  private currentIndex = 0;
  private activeModel: string = '';

  register(provider: LLMProvider, config?: ProviderConfig): void {
    this.providers.push(provider);
    if (config) this.providerConfigs.push(config);
    this.models.push(...provider.models);
    this.circuits.set(provider.name, { failures: 0, lastFailure: 0, state: 'closed' });
    getLogger().info({ provider: provider.name, models: provider.models.length }, 'LLM provider registered');
  }

  // ─── Provider Management ───────────────────────────────────

  addProvider(config: ProviderConfig): void {
    const provider = new OpenAICompatibleProvider(config);
    this.register(provider, config);
    if (!this.activeModel && config.models.length > 0) {
      this.activeModel = `${config.name}:${config.models[0]}`;
    }
  }

  removeProvider(name: string): void {
    const idx = this.providers.findIndex(p => p.name === name);
    if (idx !== -1) {
      this.providers.splice(idx, 1);
      this.providerConfigs = this.providerConfigs.filter(c => c.name !== name);
      this.circuits.delete(name);
      // Rebuild models list
      this.models = [];
      for (const p of this.providers) this.models.push(...p.models);
      getLogger().info({ provider: name }, 'LLM provider removed');
    }
  }

  getProviders(): ProviderConfig[] {
    return [...this.providerConfigs];
  }

  // ─── Model Management ──────────────────────────────────────

  getAllModels(): Array<{ provider: string; model: string; displayName: string }> {
    const result: Array<{ provider: string; model: string; displayName: string }> = [];
    for (const provider of this.providers) {
      for (const model of provider.models) {
        result.push({
          provider: provider.name,
          model,
          displayName: `${provider.name}:${model}`,
        });
      }
    }
    return result;
  }

  setActiveModel(providerModel: string): void {
    this.activeModel = providerModel;
    getLogger().info({ activeModel: providerModel }, 'Active model changed');
  }

  getActiveModel(): string {
    return this.activeModel;
  }

  // Resolve provider:model string to provider name
  private resolveProvider(modelStr: string): string {
    const colonIdx = modelStr.indexOf(':');
    if (colonIdx === -1) return modelStr;
    return modelStr.slice(0, colonIdx);
  }

  // ─── Health Checks ─────────────────────────────────────────

  async ping(): Promise<boolean> {
    const results = await Promise.all(this.providers.map(p => p.ping()));
    return results.some(r => r);
  }

  async pingProvider(name: string): Promise<{ success: boolean; latencyMs: number }> {
    const provider = this.providers.find(p => p.name === name);
    if (!provider) return { success: false, latencyMs: 0 };

    const start = Date.now();
    const ok = await provider.ping();
    return { success: ok, latencyMs: Date.now() - start };
  }

  // ─── Standard Interface ────────────────────────────────────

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

  // ─── Chat with Provider Selection ──────────────────────────

  async *chat(request: ChatRequest): AsyncGenerator<ChatChunk> {
    // If model is specified as 'provider:model', use that provider
    let targetProviders = this.getActiveProviders();
    const model = request.model || 'auto';

    if (model !== 'auto') {
      const providerName = this.resolveProvider(model);
      const specific = targetProviders.filter(p => p.name === providerName);
      if (specific.length > 0) {
        targetProviders = specific;
      }
    }

    if (targetProviders.length === 0) {
      yield { type: 'error', code: 'ALL_PROVIDERS_FAILED', message: 'No active LLM providers' };
      return;
    }

    for (const provider of targetProviders) {
      getLogger().debug({ provider: provider.name, model }, 'Trying provider');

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

      router.emit('core:llm:fallback', 'LLMRouter', 'request', {
        from: provider.name,
        to: targetProviders[targetProviders.indexOf(provider) + 1]?.name || 'none',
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

  // ─── Circuit Breaker ───────────────────────────────────────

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
