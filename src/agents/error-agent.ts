// src/agents/error-agent.ts — Centralized error handling agent

import type { Agent, AgentInput, AgentEvent, HealthStatus } from './types.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';

interface ErrorRecord {
  code: string;
  message: string;
  source: string;
  timestamp: Date;
  recovered: boolean;
  strategy?: string;
}

interface RetryState {
  attempts: number;
  maxAttempts: number;
  backoffMs: number;
  lastAttempt: Date;
}

const MAX_RETRIES = 5;
const BACKOFF_BASE = 1000;

export class ErrorAgent implements Agent {
  readonly name = 'Error-Agent';
  readonly description = 'Centralized error handling, retry, circuit breaker';
  readonly capabilities = ['error-handling', 'retry', 'circuit-breaker', 'fallback'];

  private errors: ErrorRecord[] = [];
  private retryStates = new Map<string, RetryState>();
  private circuitBreakers = new Map<string, { failures: number; open: boolean; cooldownUntil: Date }>();

  async *execute(input: AgentInput): AsyncGenerator<AgentEvent> {
    const task = input.task;
    let error: ErrorRecord;

    try {
      error = JSON.parse(task);
    } catch {
      error = { code: 'UNKNOWN', message: task, source: 'unknown', timestamp: new Date(), recovered: false };
    }

    router.emit('error:detected', this.name, input.sessionId, {
      code: error.code,
      message: error.message,
      source: error.source,
    });

    this.errors.push(error);
    getLogger().warn({ code: error.code, message: error.message }, 'Error detected');

    // Check circuit breaker
    const cb = this.circuitBreakers.get(error.source);
    if (cb?.open) {
      if (new Date() < cb.cooldownUntil) {
        yield {
          type: 'error',
          code: 'CIRCUIT_OPEN',
          message: `Circuit breaker open for ${error.source}`,
          recoverable: false,
        };
        router.emit('error:unhandled', this.name, input.sessionId, { code: error.code });
        yield { type: 'done' };
        return;
      }
      cb.open = false;
    }

    // Determine strategy
    const strategy = this.determineStrategy(error);
    getLogger().info({ code: error.code, strategy }, 'Error strategy selected');

    if (strategy === 'retry') {
      const retryKey = `${error.source}:${error.code}`;
      const state = this.retryStates.get(retryKey) || {
        attempts: 0,
        maxAttempts: MAX_RETRIES,
        backoffMs: BACKOFF_BASE,
        lastAttempt: new Date(),
      };

      if (state.attempts < state.maxAttempts) {
        state.attempts++;
        state.backoffMs = BACKOFF_BASE * Math.pow(2, state.attempts - 1);
        state.lastAttempt = new Date();
        this.retryStates.set(retryKey, state);

        router.emit('error:retry', this.name, input.sessionId, {
          attempt: state.attempts,
          maxAttempts: state.maxAttempts,
          backoffMs: state.backoffMs,
        });

        yield {
          type: 'action',
          action: 'retry',
          params: { attempt: state.attempts, backoffMs: state.backoffMs },
        };

        // Wait for backoff
        await new Promise(r => setTimeout(r, state.backoffMs));

        router.emit('error:handled', this.name, input.sessionId, {
          code: error.code,
          strategy: 'retry',
        });

        yield { type: 'result', output: { strategy: 'retry', attempt: state.attempts } };
      } else {
        // Max retries exceeded — open circuit
        this.openCircuit(error.source);
        yield {
          type: 'error',
          code: 'MAX_RETRIES_EXCEEDED',
          message: `Max retries (${MAX_RETRIES}) exceeded for ${error.code}`,
          recoverable: false,
        };
      }
    } else if (strategy === 'fallback') {
      yield {
        type: 'action',
        action: 'fallback',
        params: { from: error.source },
      };

      router.emit('error:handled', this.name, input.sessionId, {
        code: error.code,
        strategy: 'fallback',
      });

      yield { type: 'result', output: { strategy: 'fallback' } };
    } else if (strategy === 'human') {
      router.emit('agent:needs-human', this.name, input.sessionId, {
        reason: 'unrecoverable-error',
        error: error.code,
      });

      yield { type: 'needs-human' };
    }

    yield { type: 'done' };
  }

  async stop(): Promise<void> {
    this.retryStates.clear();
  }

  async health(): Promise<HealthStatus> {
    return {
      status: 'healthy',
      message: `${this.errors.length} errors tracked`,
      lastCheck: new Date(),
    };
  }

  private determineStrategy(error: ErrorRecord): 'retry' | 'fallback' | 'human' {
    const retryableCodes = ['TIMEOUT', 'MODEL_UNLOADED', '500', '503', 'NETWORK_ERROR', 'RATE_LIMIT'];
    const fatalCodes = ['FORBIDDEN', 'UNAUTHORIZED', 'INVALID_REQUEST', 'NOT_FOUND'];

    if (fatalCodes.some(c => error.code.includes(c))) return 'human';
    if (retryableCodes.some(c => error.code.includes(c))) return 'retry';
    return 'fallback';
  }

  private openCircuit(source: string): void {
    this.circuitBreakers.set(source, {
      failures: (this.circuitBreakers.get(source)?.failures || 0) + 1,
      open: true,
      cooldownUntil: new Date(Date.now() + 60000),
    });

    router.emit('error:circuit:open', this.name, 'system', { source });
    getLogger().warn({ source }, 'Circuit breaker opened');
  }

  getErrors(): ErrorRecord[] {
    return [...this.errors];
  }
}
