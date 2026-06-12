// src/agents/orchestrator.ts — Central orchestrator agent

import type { Agent, AgentInput, AgentEvent, HealthStatus } from './types.js';
import type { LLMProvider, ChatRequest } from '../providers/types.js';
import type { LLMRouter } from '../providers/router.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';
import { agentRegistry } from './registry.js';
import type { Session, Result } from '../core/models.js';
import { randomUUID } from 'crypto';

const SYSTEM_PROMPT = `You are the Voice Agent OS Orchestrator. Your job is to:
1. Understand the user's request
2. Classify the intent: file-op | web-query | info-query | complex-task | clarification-needed
3. Route to the appropriate agent or answer directly
4. For complex tasks, create a step-by-step plan

Available agents:
{{AGENTS}}

Respond in JSON format:
{
  "intent": "<intent>",
  "confidence": 0.0-1.0,
  "agent": "<agent-name-or-null>",
  "plan": ["step1", "step2"],
  "response": "<direct-response-if-simple>"
}`;

export class Orchestrator implements Agent {
  readonly name = 'Orchestrator';
  readonly description = 'Central intent classifier and agent router';
  readonly capabilities = ['routing', 'planning', 'intent-classification'];

  private llm: LLMProvider;
  private llmRouter: LLMRouter | null = null;

  constructor(llm: LLMProvider) {
    this.llm = llm;
  }

  setLLMRouter(router: LLMRouter) {
    this.llmRouter = router;
  }

  async *execute(input: AgentInput): AsyncGenerator<AgentEvent> {
    const log = getLogger();
    const corrId = randomUUID();

    router.emit('core:orchestrator:route', this.name, input.sessionId, {
      task: input.task,
    }, undefined, corrId);

    yield { type: 'thinking', content: 'Classifying intent...' };

    const agents = agentRegistry.list()
      .filter(a => a.name !== 'Orchestrator')
      .map(a => `- ${a.name}: ${a.description} [${a.capabilities.join(', ')}]`)
      .join('\n');

    const prompt = SYSTEM_PROMPT.replace('{{AGENTS}}', agents);
    const model = this.llmRouter?.getActiveModel() || input.context.session.settings.activeModel || 'auto';
    const request: ChatRequest = {
      model,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: input.task },
      ],
      temperature: 0.3,
      maxTokens: 512,
    };

    let response = '';
    try {
      for await (const chunk of this.llm.chat(request)) {
        if (chunk.type === 'content') {
          response += chunk.text;
        }
        if (chunk.type === 'error') {
          yield { type: 'error', code: chunk.code, message: chunk.message, recoverable: true };
          return;
        }
      }
    } catch (error: any) {
      yield { type: 'error', code: 'LLM_ERROR', message: error.message, recoverable: true };
      return;
    }

    let plan: any;
    try {
      plan = JSON.parse(response);
    } catch {
      // If not valid JSON, treat as direct response
      plan = { intent: 'direct', confidence: 1, response };
    }

    log.debug({ intent: plan?.intent, agent: plan?.agent }, 'Intent classified');

    // Low confidence — ask for clarification
    if (plan.confidence < 0.8 && !plan.response) {
      router.emit('agent:needs-human', this.name, input.sessionId, {
        reason: 'low_confidence',
        task: input.task,
      }, undefined, corrId);

      yield {
        type: 'needs-human',
      };
      yield { type: 'done' };
      return;
    }

    // Direct response
    if (plan.response && plan.intent === 'direct') {
      yield { type: 'result', output: plan.response };
      router.emit('core:orchestrator:done', this.name, input.sessionId, {
        result: 'direct-response',
      }, undefined, corrId);
      yield { type: 'done' };
      return;
    }

    // Route to agent
    if (plan.agent) {
      const targetAgent = agentRegistry.get(plan.agent);
      if (!targetAgent) {
        yield { type: 'error', code: 'AGENT_NOT_FOUND', message: `Agent '${plan.agent}' not found`, recoverable: false };
        yield { type: 'done' };
        return;
      }

      router.emit('core:orchestrator:plan', this.name, input.sessionId, {
        intent: plan.intent,
        plan: plan.plan,
      }, undefined, corrId);

      yield { type: 'action', action: 'route', params: { agent: plan.agent } };

      // Execute target agent
      const agentInput: AgentInput = {
        taskId: randomUUID(),
        task: input.task,
        context: input.context,
        sessionId: input.sessionId,
      };

      let agentResult: any;
      for await (const event of targetAgent.execute(agentInput)) {
        if (event.type === 'result') agentResult = event.output;
        if (event.type === 'error') {
          yield event;
          yield { type: 'done' };
          return;
        }
      }

      yield { type: 'result', output: agentResult };
      router.emit('core:orchestrator:done', this.name, input.sessionId, {
        agent: plan.agent,
      }, undefined, corrId);
    }

    yield { type: 'done' };
  }

  async stop(): Promise<void> {
    // Orchestrator doesn't maintain long-running state
  }

  async health(): Promise<HealthStatus> {
    const ping = await this.llm.ping();
    return {
      status: ping ? 'healthy' : 'unhealthy',
      message: ping ? 'LLM reachable' : 'LLM unreachable',
      lastCheck: new Date(),
    };
  }
}
