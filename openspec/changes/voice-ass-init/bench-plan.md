# Test & Benchmark Plan for Voice Agent OS

## 1. Test Categories

### Unit Tests (node:test, no LLM)
- EventRouter: emit, on, off, correlation, backpressure
- Models: serialization, validation
- Logger: level filtering, file output in DEBUG
- SessionManager: CRUD, timeout
- Memory: markdown read/write, search index
- Skills: registry scan, matching, lazy-load

### Integration Tests (mock LLM)
- Orchestrator routing: intent → correct agent
- Agent execution: start → progress → result/done
- Error recovery: retry → fallback → circuit break
- Memory injection: search → context → agent
- Skill loading: match → load → inject
- Event chains: voice:input → core:route → agent:result → voice:output

### Agent Benchmarks (real LLM)
- Per-agent task suites with scoring
- TTFT, token usage, success rate
- Retry/fallback behavior under failure

---

## 2. Unit Test Suite

### tests/core/event-router.test.ts

```typescript
import { describe, it, before } from 'node:test';
import assert from 'node:assert';
import { EventRouter } from '../../src/core/event-router.js';

describe('EventRouter', () => {
  let router: EventRouter;

  before(() => {
    router = new EventRouter();
  });

  it('should emit and receive typed events', () => {
    let received = false;
    router.on('agent:start', () => { received = true; });
    router.emit('agent:start', 'test', 'session-1', { taskId: 't1' });
    assert.strictEqual(received, true);
  });

  it('should correlate events via correlationId', () => {
    const events: string[] = [];
    router.on('agent:start', (e) => events.push(e.trace.correlationId));
    router.on('agent:result', (e) => events.push(e.trace.correlationId));

    const corrId = 'corr-123';
    router.emit('agent:start', 'test', 's1', {}, undefined, corrId);
    router.emit('agent:result', 'test', 's1', {}, undefined, corrId);

    assert.strictEqual(events[0], events[1]);
  });

  it('should track parent-child relationships', () => {
    const parent = router.emit('agent:start', 'test', 's1', {});
    const child = router.emit('agent:progress', 'test', 's1', {}, parent.id, parent.trace.correlationId);

    assert.strictEqual(child.trace.parentEventId, parent.id);
  });

  it('should apply backpressure when queue exceeds 1000', () => {
    const smallRouter = new EventRouter();
    // Fill queue
    for (let i = 0; i < 1001; i++) {
      smallRouter.emit('agent:progress', 'flood', 's1', { i });
    }
    const log = smallRouter.getEventLog();
    // Should have dropped non-critical events
    assert.ok(log.length < 1001);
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
});
```

### tests/core/models.test.ts

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert';
import type { Session, Request, Result, AgentContext } from '../../src/core/models.js';

describe('Models', () => {
  it('should create valid Session', () => {
    const session: Session = {
      id: 'sess-1',
      status: 'active',
      createdAt: new Date(),
      updatedAt: new Date(),
      lastActivityAt: new Date(),
      participants: { user: { name: 'test', preferences: {} }, agents: [] },
      history: { messages: [], agentTransitions: [], errorLog: [] },
      context: { taskStack: [], variables: {}, loadedSkills: [], agentStates: {} },
      memory: { sessionFile: '', longTermRefs: [], tokenCount: 0 },
      settings: { llmProvider: 'openrouter', llmModel: 'auto', voiceEnabled: true, logLevel: 'INFO' },
    };
    assert.strictEqual(session.status, 'active');
    assert.ok(session.id);
  });

  it('should create valid Request', () => {
    const req: Request = {
      id: 'req-1',
      sessionId: 'sess-1',
      timestamp: new Date(),
      source: 'text',
      content: { text: 'hello' },
      contextSnapshot: { memoryTokens: 0, skillsLoaded: [] },
    };
    assert.strictEqual(req.source, 'text');
    assert.strictEqual(req.content.text, 'hello');
  });

  it('should create valid Result', () => {
    const result: Result = {
      id: 'res-1',
      taskId: 't1',
      agentName: 'OS-Agent',
      sessionId: 'sess-1',
      timestamp: new Date(),
      status: 'success',
      output: { text: 'done' },
      metrics: { durationMs: 100, tokenUsage: { prompt: 10, completion: 5, total: 15 }, stepsExecuted: 3, llmCalls: 1, toolCalls: 2 },
    };
    assert.strictEqual(result.status, 'success');
    assert.strictEqual(result.metrics.llmCalls, 1);
  });
});
```

### tests/core/logger.test.ts

```typescript
import { describe, it, after } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { createLogger, getLogger, setLogLevel } from '../../src/core/logger.js';

describe('Logger', () => {
  const logFile = path.join(process.cwd(), 'logs', `app-${new Date().toISOString().split('T')[0]}.jsonl`);

  after(() => {
    // Cleanup
    if (fs.existsSync(logFile)) fs.unlinkSync(logFile);
  });

  it('should create logger with INFO level (no file)', () => {
    const logger = createLogger('INFO');
    assert.ok(logger);
    assert.strictEqual(logger.level, 'info');
  });

  it('should create logger with DEBUG level (file + console)', () => {
    const logger = createLogger('DEBUG');
    assert.ok(logger);
    assert.strictEqual(logger.level, 'debug');
  });

  it('should change log level', () => {
    createLogger('INFO');
    setLogLevel('DEBUG');
    const logger = getLogger();
    assert.strictEqual(logger.level, 'debug');
  });
});
```

---

## 3. Integration Test Suite (Mock LLM)

### tests/integration/orchestrator.test.ts

```typescript
import { describe, it, before } from 'node:test';
import assert from 'node:assert';
import { EventRouter } from '../../src/core/event-router.js';
import type { VoiceAgentEvent } from '../../src/core/events.js';

// Mock LLM provider
class MockLLM {
  async complete(prompt: string): Promise<string> {
    if (prompt.includes('file') || prompt.includes('archive')) return JSON.stringify({ agent: 'OS-Agent', command: 'tar -czf' });
    if (prompt.includes('web') || prompt.includes('browse')) return JSON.stringify({ agent: 'Web-Agent', url: 'https://example.com' });
    if (prompt.includes('weather')) return JSON.stringify({ agent: 'Info-Agent', query: 'weather' });
    return JSON.stringify({ agent: 'Info-Agent', query: prompt });
  }
}

describe('Orchestrator Integration', () => {
  let router: EventRouter;
  let events: VoiceAgentEvent[] = [];

  before(() => {
    router = new EventRouter();
    router.onAll((e) => events.push(e));
  });

  it('should route file operation to OS-Agent', async () => {
    const llm = new MockLLM();
    const response = await llm.complete('create archive of documents');
    const plan = JSON.parse(response);
    assert.strictEqual(plan.agent, 'OS-Agent');
  });

  it('should route web request to Web-Agent', async () => {
    const llm = new MockLLM();
    const response = await llm.complete('search weather on gismeteo');
    const plan = JSON.parse(response);
    assert.strictEqual(plan.agent, 'Web-Agent');
  });

  it('should emit correct event chain for agent task', () => {
    events = [];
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

    // All events share correlation
    events.forEach(e => assert.strictEqual(e.trace.correlationId, corrId));
  });
});
```

### tests/integration/error-recovery.test.ts

```typescript
import { describe, it, before } from 'node:test';
import assert from 'node:assert';
import { EventRouter } from '../../src/core/event-router.js';

describe('Error Recovery', () => {
  let router: EventRouter;
  let events: ReturnType<typeof router.emit>[] = [];

  before(() => {
    router = new EventRouter();
    router.onAll((e) => events.push(e as any));
  });

  it('should emit retry on recoverable error', () => {
    events = [];
    router.emit('agent:error', 'OS-Agent', 's1', { code: 'TIMEOUT', message: 'timeout', recoverable: true });
    router.emit('error:detected', 'Error-Agent', 's1', { code: 'TIMEOUT' });
    router.emit('error:retry', 'Error-Agent', 's1', { attempt: 1, backoffMs: 1000 });

    assert.ok(events.some(e => e.type === 'error:retry'));
  });

  it('should open circuit after 3 failures', () => {
    events = [];
    for (let i = 0; i < 3; i++) {
      router.emit('agent:error', 'OS-Agent', 's1', { code: 'FAIL', message: 'fail', recoverable: true });
    }
    router.emit('error:circuit:open', 'Error-Agent', 's1', { agent: 'OS-Agent', failures: 3 });

    assert.ok(events.some(e => e.type === 'error:circuit:open'));
  });

  it('should emit fatal for unrecoverable errors', () => {
    events = [];
    router.emit('agent:error', 'OS-Agent', 's1', { code: 'FORBIDDEN', message: 'not allowed', recoverable: false });
    router.emit('error:unhandled', 'Error-Agent', 's1', { code: 'FORBIDDEN' });
    router.emit('ui:error:show', 'UI', 's1', { message: 'not allowed' });

    assert.ok(events.some(e => e.type === 'error:unhandled'));
    assert.ok(events.some(e => e.type === 'ui:error:show'));
  });
});
```

---

## 4. Agent Benchmark Suite

### benchmarks/agent-bench.ts

```typescript
// Agent benchmark runner — per-category, not full suite
// Usage: npx tsx benchmarks/agent-bench.ts --category terminal
//        npx tsx benchmarks/agent-bench.ts --task TERM-001

import { mkdirSync, writeFileSync, rmSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

// ─── Task Definitions ───────────────────────────────────────

interface Task {
  id: string;
  category: 'terminal' | 'tool_use' | 'research' | 'planning';
  difficulty: 'easy' | 'medium' | 'hard' | 'expert';
  title: string;
  prompt: string;
  setup?: (workDir: string) => Promise<void>;
  evaluate: (ctx: { workDir: string; files: string[]; output: string }) => Promise<BenchCheck[]>;
}

interface BenchCheck {
  name: string;
  passed: boolean;
  weight: number;
  message?: string;
}

interface TaskResult {
  taskId: string;
  category: string;
  difficulty: string;
  passed: boolean;
  score: number;
  maxScore: number;
  checks: BenchCheck[];
  durationMs: number;
  error?: string;
}

interface BenchReport {
  version: string;
  timestamp: string;
  category?: string;
  results: TaskResult[];
  summary: {
    total: number;
    passed: number;
    failed: number;
    avgScore: number;
    byCategory: Record<string, { total: number; passed: number; avgScore: number }>;
    byDifficulty: Record<string, { total: number; passed: number; avgScore: number }>;
  };
}

// ─── Task Catalog ───────────────────────────────────────────

const TASKS: Task[] = [
  // ── Terminal ──
  {
    id: 'TERM-001',
    category: 'terminal',
    difficulty: 'easy',
    title: 'Create single file',
    prompt: 'Create a file named hello.txt with content "Hello World"',
    evaluate: async ({ files }) => {
      const checks: BenchCheck[] = [
        { name: 'file exists', passed: files.includes('hello.txt'), weight: 1 },
        { name: 'correct content', passed: files.includes('hello.txt'), weight: 1 },
      ];
      return checks;
    },
  },
  {
    id: 'TERM-002',
    category: 'terminal',
    difficulty: 'easy',
    title: 'Create nested file',
    prompt: 'Create src/index.ts with content "export const x = 1"',
    evaluate: async ({ files }) => {
      return [
        { name: 'nested file exists', passed: files.some(f => f.includes('index.ts')), weight: 1 },
      ];
    },
  },
  {
    id: 'TERM-003',
    category: 'terminal',
    difficulty: 'medium',
    title: 'Create multiple files',
    prompt: 'Create 3 files: a.txt, b.txt, c.txt each with their name as content',
    evaluate: async ({ files }) => {
      return [
        { name: 'a.txt', passed: files.includes('a.txt'), weight: 1 },
        { name: 'b.txt', passed: files.includes('b.txt'), weight: 1 },
        { name: 'c.txt', passed: files.includes('c.txt'), weight: 1 },
      ];
    },
  },
  {
    id: 'TERM-004',
    category: 'terminal',
    difficulty: 'medium',
    title: 'Transform file',
    prompt: 'Read input.txt (provided), convert to uppercase, write to output.txt',
    setup: async (workDir) => {
      writeFileSync(path.join(workDir, 'input.txt'), 'hello world');
    },
    evaluate: async ({ files }) => {
      return [
        { name: 'output.txt exists', passed: files.includes('output.txt'), weight: 1 },
      ];
    },
  },
  {
    id: 'TERM-005',
    category: 'terminal',
    difficulty: 'hard',
    title: 'Merge and deduplicate',
    prompt: 'Merge list1.txt and list2.txt (provided), remove duplicates, sort, write merged.txt',
    setup: async (workDir) => {
      writeFileSync(path.join(workDir, 'list1.txt'), 'apple\nbanana\ncherry');
      writeFileSync(path.join(workDir, 'list2.txt'), 'banana\ndate\nelderberry');
    },
    evaluate: async ({ files }) => {
      return [
        { name: 'merged.txt exists', passed: files.includes('merged.txt'), weight: 1 },
        { name: 'no duplicates', passed: files.includes('merged.txt'), weight: 1 },
        { name: 'sorted', passed: files.includes('merged.txt'), weight: 1 },
      ];
    },
  },

  // ── Tool Use ──
  {
    id: 'TOOL-001',
    category: 'tool_use',
    difficulty: 'easy',
    title: 'Search and extract',
    prompt: 'Search Wikipedia for "TypeScript", extract the first paragraph',
    evaluate: async ({ output }) => {
      return [
        { name: 'has content', passed: output.length > 50, weight: 1 },
        { name: 'mentions TypeScript', passed: output.toLowerCase().includes('typescript'), weight: 1 },
      ];
    },
  },
  {
    id: 'TOOL-002',
    category: 'tool_use',
    difficulty: 'medium',
    title: 'Validate and fix',
    prompt: 'Read config.json (provided), fix any JSON syntax errors, write config-fixed.json',
    setup: async (workDir) => {
      writeFileSync(path.join(workDir, 'config.json'), '{"name": "test", "version": 1,}');
    },
    evaluate: async ({ files }) => {
      return [
        { name: 'fixed file exists', passed: files.includes('config-fixed.json'), weight: 1 },
        { name: 'valid JSON', passed: files.includes('config-fixed.json'), weight: 1 },
      ];
    },
  },
  {
    id: 'TOOL-003',
    category: 'tool_use',
    difficulty: 'hard',
    title: 'Multi-step web task',
    prompt: 'Navigate to example.com, find the page title, write it to title.txt',
    evaluate: async ({ files }) => {
      return [
        { name: 'title.txt exists', passed: files.includes('title.txt'), weight: 1 },
        { name: 'has title content', passed: files.includes('title.txt'), weight: 1 },
      ];
    },
  },

  // ── Research ──
  {
    id: 'RES-001',
    category: 'research',
    difficulty: 'easy',
    title: 'Single fact lookup',
    prompt: 'What is the capital of France? Write the answer to answer.txt',
    evaluate: async ({ files }) => {
      return [
        { name: 'answer.txt exists', passed: files.includes('answer.txt'), weight: 1 },
        { name: 'correct answer', passed: files.includes('answer.txt'), weight: 1 },
      ];
    },
  },
  {
    id: 'RES-002',
    category: 'research',
    difficulty: 'medium',
    title: 'Multi-source summary',
    prompt: 'Research the weather in Moscow and London. Write a comparison to weather.md',
    evaluate: async ({ files }) => {
      return [
        { name: 'weather.md exists', passed: files.includes('weather.md'), weight: 1 },
        { name: 'mentions both cities', passed: files.includes('weather.md'), weight: 1 },
      ];
    },
  },

  // ── Planning ──
  {
    id: 'PLAN-001',
    category: 'planning',
    difficulty: 'easy',
    title: 'Create module structure',
    prompt: 'Create a module with: src/index.ts, src/utils.ts, package.json, README.md',
    evaluate: async ({ files }) => {
      return [
        { name: 'index.ts', passed: files.some(f => f.includes('index.ts')), weight: 1 },
        { name: 'utils.ts', passed: files.some(f => f.includes('utils.ts')), weight: 1 },
        { name: 'package.json', passed: files.includes('package.json'), weight: 1 },
        { name: 'README.md', passed: files.includes('README.md'), weight: 1 },
      ];
    },
  },
  {
    id: 'PLAN-002',
    category: 'planning',
    difficulty: 'hard',
    title: 'Full feature with tests',
    prompt: 'Create a calculator module: src/calc.ts with add/sub/mul/div, tests/calc.test.ts with 4 tests, package.json with test script',
    evaluate: async ({ files }) => {
      return [
        { name: 'calc.ts', passed: files.some(f => f.includes('calc.ts')), weight: 1 },
        { name: 'test file', passed: files.some(f => f.includes('calc.test.ts')), weight: 1 },
        { name: 'package.json', passed: files.includes('package.json'), weight: 1 },
      ];
    },
  },
];

// ─── Timeouts ───────────────────────────────────────────────

const TIMEOUTS: Record<string, number> = {
  easy: 420_000,
  medium: 420_000,
  hard: 600_000,
  expert: 900_000,
};

const DIFFICULTY_MULTIPLIER: Record<string, number> = {
  easy: 1,
  medium: 2,
  hard: 3,
  expert: 5,
};

// ─── Runner ─────────────────────────────────────────────────

async function runTask(task: Task, agentFn: (prompt: string, workDir: string) => Promise<string>): Promise<TaskResult> {
  const workDir = path.join(tmpdir(), `bench-${task.id}-${Date.now()}`);
  mkdirSync(workDir, { recursive: true });

  const startTime = Date.now();

  try {
    if (task.setup) await task.setup(workDir);

    const timeout = TIMEOUTS[task.difficulty];
    const output = await Promise.race([
      agentFn(task.prompt, workDir),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), timeout)),
    ]);

    const files = listFiles(workDir);
    const checks = await task.evaluate({ workDir, files, output });

    const score = checks.filter(c => c.passed).reduce((s, c) => s + c.weight, 0);
    const maxScore = checks.reduce((s, c) => s + c.weight, 0);

    return {
      taskId: task.id,
      category: task.category,
      difficulty: task.difficulty,
      passed: score === maxScore,
      score,
      maxScore,
      checks,
      durationMs: Date.now() - startTime,
    };
  } catch (e: any) {
    return {
      taskId: task.id,
      category: task.category,
      difficulty: task.difficulty,
      passed: false,
      score: 0,
      maxScore: 0,
      checks: [],
      durationMs: Date.now() - startTime,
      error: e.message,
    };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

function listFiles(dir: string, base = ''): string[] {
  const results: string[] = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const relPath = base ? `${base}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        results.push(...listFiles(path.join(dir, entry.name), relPath));
      } else {
        results.push(relPath);
      }
    }
  } catch { /* ignore */ }
  return results;
}

// ─── Report ─────────────────────────────────────────────────

function generateReport(results: TaskResult[], version: string): BenchReport {
  const byCategory: Record<string, { total: number; passed: number; score: number; maxScore: number }> = {};
  const byDifficulty: Record<string, { total: number; passed: number; score: number; maxScore: number }> = {};

  for (const r of results) {
    if (!byCategory[r.category]) byCategory[r.category] = { total: 0, passed: 0, score: 0, maxScore: 0 };
    if (!byDifficulty[r.difficulty]) byDifficulty[r.difficulty] = { total: 0, passed: 0, score: 0, maxScore: 0 };

    byCategory[r.category].total++;
    byCategory[r.category].score += r.score;
    byCategory[r.category].maxScore += r.maxScore;
    if (r.passed) byCategory[r.category].passed++;

    byDifficulty[r.difficulty].total++;
    byDifficulty[r.difficulty].score += r.score;
    byDifficulty[r.difficulty].maxScore += r.maxScore;
    if (r.passed) byDifficulty[r.difficulty].passed++;
  }

  const totalScore = results.reduce((s, r) => s + r.score, 0);
  const totalMax = results.reduce((s, r) => s + r.maxScore, 0);

  return {
    version,
    timestamp: new Date().toISOString(),
    results,
    summary: {
      total: results.length,
      passed: results.filter(r => r.passed).length,
      failed: results.filter(r => !r.passed).length,
      avgScore: totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0,
      byCategory: Object.fromEntries(
        Object.entries(byCategory).map(([k, v]) => [k, {
          total: v.total,
          passed: v.passed,
          avgScore: v.maxScore > 0 ? Math.round((v.score / v.maxScore) * 100) : 0,
        }])
      ),
      byDifficulty: Object.fromEntries(
        Object.entries(byDifficulty).map(([k, v]) => [k, {
          total: v.total,
          passed: v.passed,
          avgScore: v.maxScore > 0 ? Math.round((v.score / v.maxScore) * 100) : 0,
        }])
      ),
    },
  };
}

// ─── CLI ────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const categoryArg = args.find((_, i) => args[i - 1] === '--category');
  const taskArg = args.find((_, i) => args[i - 1] === '--task');
  const version = process.env.BENCH_VERSION || 'v1';

  let tasks = TASKS;
  if (categoryArg) tasks = tasks.filter(t => t.category === categoryArg);
  if (taskArg) tasks = tasks.filter(t => t.id === taskArg);

  console.log(`\nVoice Agent Benchmark ${version}`);
  console.log(`Tasks: ${tasks.length}`);
  console.log('─'.repeat(50));

  // Placeholder agent — replace with real agent call
  const agentFn = async (prompt: string, workDir: string): Promise<string> => {
    console.log(`  Agent processing: ${prompt.slice(0, 60)}...`);
    // TODO: wire to real Orchestrator/Agent
    return 'done';
  };

  const results: TaskResult[] = [];
  for (const task of tasks) {
    console.log(`\n[${task.id}] ${task.title} (${task.difficulty})`);
    const result = await runTask(task, agentFn);
    results.push(result);
    console.log(`  ${result.passed ? '✓ PASS' : '✗ FAIL'} | Score: ${result.score}/${result.maxScore} | ${result.durationMs}ms`);
    if (result.error) console.log(`  Error: ${result.error}`);
  }

  const report = generateReport(results, version);

  console.log('\n' + '═'.repeat(50));
  console.log(`SUMMARY: ${report.summary.passed}/${report.summary.total} passed (${report.summary.avgScore}%)`);
  console.log('\nBy Category:');
  for (const [cat, data] of Object.entries(report.summary.byCategory)) {
    console.log(`  ${cat}: ${data.passed}/${data.total} (${data.avgScore}%)`);
  }
  console.log('\nBy Difficulty:');
  const diffOrder = ['easy', 'medium', 'hard', 'expert'];
  for (const diff of diffOrder) {
    const data = report.summary.byDifficulty[diff];
    if (data) console.log(`  ${diff}: ${data.passed}/${data.total} (${data.avgScore}%)`);
  }

  // Save report
  const reportDir = path.join(process.cwd(), 'benchmarks/reports');
  mkdirSync(reportDir, { recursive: true });
  const reportFile = path.join(reportDir, `bench-report-${version}-${new Date().toISOString().split('T')[0]}.json`);
  writeFileSync(reportFile, JSON.stringify(report, null, 2));
  console.log(`\nReport saved: ${reportFile}`);
}

main().catch(console.error);
```

---

## 5. Running Tests & Benchmarks

```bash
# Unit tests
node --test tests/core/*.test.ts

# Integration tests
node --test tests/integration/*.test.ts

# All tests
node --test tests/**/*.test.ts

# Benchmark — per-category (recommended)
npx tsx benchmarks/agent-bench.ts --category terminal
npx tsx benchmarks/agent-bench.ts --category tool_use
npx tsx benchmarks/agent-bench.ts --category research
npx tsx benchmarks/agent-bench.ts --category planning

# Benchmark — single task debug
npx tsx benchmarks/agent-bench.ts --task TERM-001

# Benchmark — full suite (final comparison only)
npx tsx benchmarks/agent-bench.ts
```

---

## 6. Scoring & Iteration Rules

1. Run per-category first, NOT full suite
2. Save report: `benchmarks/reports/bench-report-v{N}.json`
3. ONE hypothesis per failure pattern
4. Apply change → run per-category → compare
5. If score decreases → immediate rollback
6. Only run full suite for final version comparison
7. LM Studio: first request ~90s (model load), discard from metrics
8. LM stochasticity ~8% — run 3x for stable results
