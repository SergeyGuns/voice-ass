import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Models', () => {
  it('should validate Session structure', () => {
    const session = {
      id: 'sess-1',
      status: 'active' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastActivityAt: new Date(),
      participants: { user: { name: 'test', preferences: {} }, agents: [] as string[] },
      history: { messages: [], agentTransitions: [], errorLog: [] },
      context: { taskStack: [] as string[], variables: {}, loadedSkills: [] as string[], agentStates: {} },
      memory: { sessionFile: '', longTermRefs: [] as string[], tokenCount: 0 },
      settings: { llmProvider: 'openrouter', llmModel: 'auto', voiceEnabled: true, logLevel: 'INFO' as const },
    };
    assert.strictEqual(session.status, 'active');
    assert.ok(session.id);
    assert.ok(Array.isArray(session.participants.agents));
  });

  it('should validate Request structure', () => {
    const req = {
      id: 'req-1',
      sessionId: 'sess-1',
      timestamp: new Date(),
      source: 'text' as const,
      content: { text: 'hello' },
      contextSnapshot: { memoryTokens: 0, skillsLoaded: [] as string[] },
    };
    assert.strictEqual(req.source, 'text');
    assert.strictEqual(req.content.text, 'hello');
  });

  it('should validate Result structure', () => {
    const result = {
      id: 'res-1',
      taskId: 't1',
      agentName: 'OS-Agent',
      sessionId: 'sess-1',
      timestamp: new Date(),
      status: 'success' as const,
      output: { text: 'done' },
      metrics: { durationMs: 100, tokenUsage: { prompt: 10, completion: 5, total: 15 }, stepsExecuted: 3, llmCalls: 1, toolCalls: 2 },
    };
    assert.strictEqual(result.status, 'success');
    assert.strictEqual(result.metrics.llmCalls, 1);
    assert.strictEqual(result.metrics.tokenUsage.total, 15);
  });

  it('should validate AgentContext structure', () => {
    const ctx = {
      session: {} as any,
      request: {} as any,
      workingMemory: [],
      availableSkills: [],
      constraints: { maxSteps: 15, timeoutMs: 420000, maxTokens: 4096, allowedActions: ['read', 'write'] },
      execution: { stepCount: 0, startTime: new Date(), childTaskIds: [] },
    };
    assert.strictEqual(ctx.constraints.maxSteps, 15);
    assert.ok(Array.isArray(ctx.constraints.allowedActions));
  });
});
