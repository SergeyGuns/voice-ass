// src/core/event-router.ts — Typed event bus with correlation, filtering, backpressure

import { EventEmitter } from 'events';
import { VoiceAgentEvent, EventType } from './events.js';
import { getLogger } from './logger.js';

let seq = 0;

function generateId(): string {
  return `${Date.now()}-${++seq}`;
}

export class EventRouter {
  private emitter = new EventEmitter();
  private eventLog: VoiceAgentEvent[] = [];
  private maxQueue = 1000;

  emit<T extends EventType>(
    type: T,
    source: string,
    sessionId: string,
    payload: Record<string, unknown> = {},
    parentEventId?: string,
    correlationId?: string
  ): VoiceAgentEvent<T> {
    const log = getLogger();

    const event: VoiceAgentEvent<T> = {
      id: generateId(),
      type,
      timestamp: new Date(),
      source,
      sessionId,
      payload,
      trace: {
        correlationId: correlationId || generateId(),
        parentEventId,
        depth: parentEventId ? 1 : 0,
      },
    };

    // Backpressure
    if (this.eventLog.length >= this.maxQueue) {
      log.warn('Event queue full, dropping non-critical events');
      // Keep errors and control events
      this.eventLog = this.eventLog.filter(
        (e) => e.type.startsWith('error:') || e.type.startsWith('agent:')
      );
    }

    this.eventLog.push(event);
    this.emitter.emit(type, event);
    this.emitter.emit('*', event);

    log.debug({ eventId: event.id, type, source }, 'Event emitted');
    return event;
  }

  on<T extends EventType>(type: T, handler: (event: VoiceAgentEvent<T>) => void): void {
    this.emitter.on(type, handler as (event: VoiceAgentEvent) => void);
  }

  onAll(handler: (event: VoiceAgentEvent) => void): void {
    this.emitter.on('*', handler);
  }

  off<T extends EventType>(type: T, handler: (event: VoiceAgentEvent<T>) => void): void {
    this.emitter.off(type, handler as (event: VoiceAgentEvent) => void);
  }

  getEventLog(): VoiceAgentEvent[] {
    return [...this.eventLog];
  }

  clearLog(): void {
    this.eventLog = [];
  }
}

// Singleton
export const router = new EventRouter();
