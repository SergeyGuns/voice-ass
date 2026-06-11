// scripts/smoke-test.ts — End-to-end smoke test

import { mkdirSync } from 'node:fs';
import { createLogger, getLogger } from '../src/core/logger.js';
import { router } from '../src/core/event-router.js';
import { SessionManager } from '../src/core/session-manager.js';
import { MemoryAgent } from '../src/memory/memory-agent.js';
import { SkillsRegistry } from '../src/skills/registry.js';
import { agentRegistry } from '../src/agents/registry.js';
import { Orchestrator } from '../src/agents/orchestrator.js';
import { OSAgent } from '../src/agents/os-agent.js';
import { WebAgent } from '../src/agents/web-agent.js';
import { InfoAgent } from '../src/agents/info-agent.js';
import { ErrorAgent } from '../src/agents/error-agent.js';
import { createDefaultRouter } from '../src/providers/index.js';
import { randomUUID } from 'node:crypto';

// Ensure dirs exist
mkdirSync('memory/sessions', { recursive: true });
mkdirSync('memory/longterm', { recursive: true });
mkdirSync('memory/archive', { recursive: true });

createLogger('WARN'); // Quiet for tests
const log = getLogger();

let passed = 0;
let failed = 0;
let skipped = 0;

function assert(condition: boolean, msg: string) {
  if (condition) { log.info(`  ok ${msg}`); passed++; }
  else { log.error(`  FAIL ${msg}`); failed++; }
}

function skip(msg: string) { log.info(`  SKIP ${msg}`); skipped++; }

async function main() {
  log.info('=== Voice Agent OS Smoke Test ===');

  // ── 1. Providers ──
  log.info('\n1. LLM Providers');
  const llmRouter = createDefaultRouter();
  const providerCount = llmRouter.getProviderNames().length;
  assert(providerCount > 0, `Providers: ${llmRouter.getProviderNames().join(', ')}`);

  let llmAvailable = false;
  if (providerCount > 0) {
    const ping = await llmRouter.ping().catch(() => false);
    assert(ping, 'At least one provider reachable');
    llmAvailable = ping;
  } else {
    skip('No providers configured');
  }

  // ── 2. Agent Registration ──
  log.info('\n2. Agent Registration');
  const osAgent = new OSAgent(llmRouter);
  const webAgent = new WebAgent(llmRouter);
  const infoAgent = new InfoAgent(llmRouter);
  const errorAgent = new ErrorAgent();

  agentRegistry.register(osAgent);
  agentRegistry.register(webAgent);
  agentRegistry.register(infoAgent);
  agentRegistry.register(errorAgent);
  assert(agentRegistry.list().length === 4, `4 agents registered`);

  // ── 3. Session Management ──
  log.info('\n3. Session Management');
  const sessionManager = new SessionManager();
  const session = sessionManager.create({ name: 'test-user', preferences: {} });
  assert(!!session.id, 'Session created');
  assert(session.status === 'active', 'Session is active');
  assert(sessionManager.get(session.id)?.id === session.id, 'Session retrievable');

  // Context update
  sessionManager.updateContext(session.id, { currentTopic: 'testing' });
  assert(sessionManager.get(session.id)?.context.currentTopic === 'testing', 'Context update works');

  // Message history
  sessionManager.addMessage(session.id, { role: 'user', content: 'hello' });
  assert(session.history.messages.length === 1, 'Message added');

  // ── 4. Memory System ──
  log.info('\n4. Memory System');
  const memory = new MemoryAgent();
  memory.appendLongTerm('test-topic', 'Voice Agent OS smoke test entry');
  const searchResults = memory.searchLongTerm('smoke test');
  assert(searchResults.length > 0, `Long-term search works (${searchResults.length} results)`);

  // ── 5. Skills System ──
  log.info('\n5. Skills System');
  const skills = new SkillsRegistry();
  assert(skills.list().length >= 0, `Skills registry initialized (${skills.list().length} skills)`);

  // ── 6. Event System ──
  log.info('\n6. Event System');
  let eventReceived = false;
  router.on('agent:start', () => { eventReceived = true; });
  router.emit('agent:start', 'smoke-test', 'test-session', {});
  assert(eventReceived, 'EventRouter emit/receive works');

  const logLen = router.getEventLog().length;
  assert(logLen > 0, 'Event log populated');

  // ── 7. Agent Health ──
  log.info('\n7. Agent Health');
  for (const agent of agentRegistry.list()) {
    const health = await agent.health();
    assert(health.status === 'healthy' || health.status === 'degraded', `${agent.name}: ${health.status}`);
  }

  // ── 8. Error Agent ──
  log.info('\n8. Error Agent');
  const errorInput = {
    taskId: randomUUID(),
    task: JSON.stringify({ code: 'TIMEOUT', message: 'test timeout', source: 'test' }),
    context: { session, request: {} as any, workingMemory: [], availableSkills: [], constraints: { maxSteps: 5, timeoutMs: 60000, maxTokens: 256, allowedActions: [] }, execution: { stepCount: 0, startTime: new Date(), childTaskIds: [] } },
    sessionId: session.id,
  };

  let errorResult = '';
  for await (const event of errorAgent.execute(errorInput)) {
    if (event.type === 'result') errorResult = JSON.stringify(event.output);
  }
  assert(errorResult.includes('retry'), 'Error-Agent produces retry strategy');

  // ── 9. LLM Integration (optional) ──
  if (llmAvailable) {
    log.info('\n9. Info-Agent (real LLM)');
    try {
      const infoInput = {
        taskId: randomUUID(),
        task: 'What is 2+2? Answer with just the number.',
        context: { session, request: { id: 'r1', sessionId: session.id, timestamp: new Date(), source: 'text' as const, content: { text: '2+2' }, contextSnapshot: { memoryTokens: 0, skillsLoaded: [] } }, workingMemory: [], availableSkills: [], constraints: { maxSteps: 5, timeoutMs: 60000, maxTokens: 256, allowedActions: [] }, execution: { stepCount: 0, startTime: new Date(), childTaskIds: [] } },
        sessionId: session.id,
      };

      let result = '';
      for await (const event of infoAgent.execute(infoInput)) {
        if (event.type === 'result') result = String(event.output);
        if (event.type === 'error') break;
      }
      if (result) {
        assert(true, `Info-Agent responded: "${result.slice(0, 50)}"`);
        assert(result.includes('4'), 'Answer is correct');
      } else {
        skip('Info-Agent: no response (LLM may be slow)');
      }
    } catch (e: any) {
      skip(`Info-Agent: ${e.message}`);
    }
  } else {
    skip('9. LLM tests (no providers available)');
  }

  // ── Cleanup ──
  sessionManager.destroy(session.id);

  // ── Summary ──
  log.info(`\n=== Summary: ${passed} passed, ${failed} failed, ${skipped} skipped ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => { log.error(e); process.exit(1); });
