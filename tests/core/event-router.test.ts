import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { EventRouter } from '../../src/core/event-router.js';

describe('EventRouter', () => {
  let router: EventRouter;

  beforeEach(() => {
    router = new EventRouter();
  });

  it('should emit and receive typed events', () => {
    let received = false;
    router.on('agent:start', () => { received = true; });
    router.emit('agent:start', 'test', 'session-1', { taskId: 't1' });
    assert.strictEqual(received, true);
  });

  it('should correlate events via correlationId', () => {
    const ids: string[] = [];
    router.on('agent:start', (e) => ids.push(e.trace.correlationId));
    router.on('agent:result', (e) => ids.push(e.trace.correlationId));
    const corrId = 'corr-123';
    router.emit('agent:start', 'test', 's1', {}, undefined, corrId);
    router.emit('agent:result', 'test', 's1', {}, undefined, corrId);
    assert.strictEqual(ids[0], ids[1]);
    assert.strictEqual(ids[0], corrId);
  });

  it('should track parent-child relationships', () => {
    const parent = router.emit('agent:start', 'test', 's1', {});
    const child = router.emit('agent:progress', 'test', 's1', {}, parent.id, parent.trace.correlationId);
    assert.strictEqual(child.trace.parentEventId, parent.id);
  });

  it('should support wildcard subscription', () => {
    let count = 0;
    router.onAll(() => { count++; });
    router.emit('agent:start', 'test', 's1', {});
    router.emit('agent:done', 'test', 's1', {});
    assert.strictEqual(count, 2);
  });

  it('should support unsubscribe', () => {
    let count = 0;
    const handler = () => { count++; };
    router.on('agent:start', handler);
    router.emit('agent:start', 'test', 's1', {});
    router.off('agent:start', handler);
    router.emit('agent:start', 'test', 's1', {});
    assert.strictEqual(count, 1);
  });

  it('should include event in log', () => {
    router.emit('agent:start', 'test', 's1', { taskId: 't1' });
    const log = router.getEventLog();
    assert.strictEqual(log.length, 1);
    assert.strictEqual(log[0].type, 'agent:start');
    assert.strictEqual(log[0].source, 'test');
  });

  it('should clear log', () => {
    router.emit('agent:start', 'test', 's1', {});
    router.clearLog();
    assert.strictEqual(router.getEventLog().length, 0);
  });
});
