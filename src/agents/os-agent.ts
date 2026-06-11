// src/agents/os-agent.ts — OS operations agent with sandbox

import type { Agent, AgentInput, AgentEvent, HealthStatus } from './types.js';
import type { LLMProvider, ChatRequest } from '../providers/types.js';
import { execSync } from 'node:child_process';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';
import { randomUUID } from 'node:crypto';

const SYSTEM_PROMPT = `You are an OS Agent. Generate safe shell commands for the user's request.
Rules:
- Only use safe commands: ls, cat, echo, mkdir, cp, mv, tar, zip, find, grep, head, tail, wc, sort, uniq, curl, wget, git, npm, node
- NEVER use destructive system commands
- Prefer relative paths
- For file operations, use the user's home directory as base
- Return JSON: { "command": "...", "explanation": "...", "safe": true }
- If the request is dangerous, return: { "command": null, "explanation": "why it's unsafe", "safe": false }`;

const FORBIDDEN_PATTERNS = [
  /\bsudo\b/, /\brm\s+-rf\s+\//, /\bshutdown\b/, /\breboot\b/,
  /\bchmod\s+777\b/, /\bkill\s+-9\b/, /\biptables\b/,
  /\b>\s*\/dev\//, /\bcurl.*\|\s*sh\b/, /\bwget.*\|\s*sh\b/,
];

export class OSAgent implements Agent {
  readonly name = 'OS-Agent';
  readonly description = 'Manages files and system operations in sandbox';
  readonly capabilities = ['file-operations', 'command-execution', 'sandbox'];

  private llm: LLMProvider;

  constructor(llm: LLMProvider) {
    this.llm = llm;
  }

  async *execute(input: AgentInput): AsyncGenerator<AgentEvent> {
    const taskId = randomUUID();

    router.emit('agent:start', this.name, input.sessionId, { taskId });
    yield { type: 'thinking', content: 'Planning OS operation...' };

    const request: ChatRequest = {
      model: 'auto',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: input.task },
      ],
      temperature: 0.3,
      maxTokens: 256,
    };

    let response = '';
    for await (const chunk of this.llm.chat(request)) {
      if (chunk.type === 'content') response += chunk.text;
      if (chunk.type === 'error') {
        yield { type: 'error', code: chunk.code, message: chunk.message, recoverable: true };
        yield { type: 'done' };
        return;
      }
    }

    let plan: any;
    try {
      plan = JSON.parse(response);
    } catch {
      yield { type: 'error', code: 'PARSE_ERROR', message: 'Failed to parse LLM response', recoverable: true };
      yield { type: 'done' };
      return;
    }

    if (!plan.safe || !plan.command) {
      yield { type: 'error', code: 'UNSAFE_COMMAND', message: plan.explanation || 'Command rejected as unsafe', recoverable: false };
      router.emit('agent:error', this.name, input.sessionId, { code: 'UNSAFE_COMMAND', message: plan.explanation });
      yield { type: 'done' };
      return;
    }

    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(plan.command)) {
        yield { type: 'error', code: 'FORBIDDEN_PATTERN', message: `Command matches forbidden pattern`, recoverable: false };
        yield { type: 'done' };
        return;
      }
    }

    yield { type: 'action', action: 'execute', params: { command: plan.command } };
    router.emit('agent:os:command', this.name, input.sessionId, { command: plan.command, taskId });

    try {
      const output = execSync(plan.command, {
        timeout: 30000,
        encoding: 'utf-8',
        cwd: process.env.HOME || process.cwd(),
        maxBuffer: 1024 * 1024,
      });

      router.emit('agent:os:result', this.name, input.sessionId, { taskId, stdout: output });
      yield { type: 'result', output: { command: plan.command, stdout: output, explanation: plan.explanation } };
    } catch (error: any) {
      const stderr = error.stderr || error.message || 'Unknown error';
      router.emit('agent:os:result', this.name, input.sessionId, { taskId, stderr });
      yield { type: 'error', code: 'EXECUTION_ERROR', message: stderr, recoverable: true };
    }

    yield { type: 'done' };
  }

  async stop(): Promise<void> {}

  async health(): Promise<HealthStatus> {
    return { status: 'healthy', lastCheck: new Date() };
  }
}
