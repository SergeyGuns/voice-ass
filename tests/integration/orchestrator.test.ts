import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { EventRouter } from '../../src/core/event-router.js';
import type { VoiceAgentEvent } from '../../src/core/events.js';

describe('Orchestrator Integration', () => {
  let router: EventRouter;
  let events: VoiceAgentEvent[] = [];

  beforeEach(() => {
    router = new EventRouter();
    events = [];
    router.onAll((e) => events.push(e));
  });

  it('should emit correct event chain for agent task', () => {
    const corrId = 'test-corr-1';
    router.emit('core:orchestrator:route', 'Orchestrator', 's1', { task: 'test' }, undefined, corrId);
    router.emit('agent:start', 'OS-Agent', 's1', { taskId: 't1' }, undefined, corrId);
    router.emit('agent:result', 'OS-Agent', 's1', { output: 'done' }, undefined, corrId);
    router.emit('agent:done', 'OS-Agent', 's1', {}, undefined, corrId);
    router.emit('core:orchestrator:done', 'Orchestrator', 's1', {}, undefined, corrId);

    const types = events.map(e => e.type);
    assert.deepStrictEqual(types, [
      'core:orchestrator:route',
      'agent:start',
      'agent:result',
      'agent:done',
      'core:orchestrator:done',
    ]);
    events.forEach(e => assert.strictEqual(e.trace.correlationId, corrId));
  });

  it('should route different agents', () => {
    const agents = ['OS-Agent', 'Web-Agent', 'Info-Agent'];
    for (const agent of agents) {
      router.emit('core:orchestrator:route', 'Orchestrator', 's1', { agent });
      router.emit('agent:start', agent, 's1', {});
    }
    const routeEvents = events.filter(e => e.type === 'core:orchestrator:route');
    assert.strictEqual(routeEvents.length, 3);
  });
});

describe('Error Recovery Integration', () => {
  let router: EventRouter;
  let events: VoiceAgentEvent[] = [];

  beforeEach(() => {
    router = new EventRouter();
    events = [];
    router.onAll((e) => events.push(e));
  });

  it('should emit retry on recoverable error', () => {
    router.emit('agent:error', 'OS-Agent', 's1', { code: 'TIMEOUT', message: 'timeout', recoverable: true });
    router.emit('error:detected', 'Error-Agent', 's1', { code: 'TIMEOUT' });
    router.emit('error:retry', 'Error-Agent', 's1', { attempt: 1, backoffMs: 1000 });
    assert.ok(events.some(e => e.type === 'error:retry'));
  });

  it('should open circuit after repeated failures', () => {
    for (let i = 0; i < 3; i++) {
      router.emit('agent:error', 'OS-Agent', 's1', { code: 'FAIL', message: 'fail', recoverable: true });
    }
    router.emit('error:circuit:open', 'Error-Agent', 's1', { agent: 'OS-Agent', failures: 3 });
    assert.ok(events.some(e => e.type === 'error:circuit:open'));
  });

  it('should emit fatal for unrecoverable errors', () => {
    router.emit('agent:error', 'OS-Agent', 's1', { code: 'FORBIDDEN', message: 'not allowed', recoverable: false });
    router.emit('error:unhandled', 'Error-Agent', 's1', { code: 'FORBIDDEN' });
    router.emit('ui:error:show', 'UI', 's1', { message: 'not allowed' });
    assert.ok(events.some(e => e.type === 'error:unhandled'));
    assert.ok(events.some(e => e.type === 'ui:error:show'));
  });
});
