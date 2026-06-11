// src/agents/info-agent.ts — Information queries agent

import type { Agent, AgentInput, AgentEvent, HealthStatus } from './types.js';
import type { LLMProvider, ChatRequest } from '../providers/types.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';
import { randomUUID } from 'node:crypto';

const SYSTEM_PROMPT = `You are an Info Agent. Answer questions using available information.
For weather, time, facts, and calculations — provide direct, concise answers.`;

export class InfoAgent implements Agent {
  readonly name = 'Info-Agent';
  readonly description = 'Answers queries: weather, time, facts, calculations';
  readonly capabilities = ['weather', 'time', 'facts', 'calculations'];

  private llm: LLMProvider;

  constructor(llm: LLMProvider) {
    this.llm = llm;
  }

  async *execute(input: AgentInput): AsyncGenerator<AgentEvent> {
    const taskId = randomUUID();
    router.emit('agent:start', this.name, input.sessionId, { taskId });
    yield { type: 'thinking', content: 'Processing query...' };

    const isWeather = /weather|temperature|forecast/i.test(input.task);
    let extraContext = '';

    if (isWeather) {
      yield { type: 'thinking', content: 'Fetching weather data...' };
      try {
        const locationMatch = input.task.match(/(?:in|at|for)\s+([A-Za-z\s]+?)(?:\?|$)/i);
        const location = locationMatch ? locationMatch[1].trim() : 'Moscow';
        const url = `https://wttr.in/${encodeURIComponent(location)}?format=j1`;
        const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const data = await res.json();
          const c = data.current_condition?.[0];
          if (c) {
            extraContext = `Weather in ${location}: ${c.temp_C}°C, ${c.weatherDesc?.[0]?.value}, humidity ${c.humidity}%`;
          }
        }
      } catch (e: any) {
        getLogger().warn({ error: e.message }, 'Weather fetch failed');
      }
    }

    const msgs: ChatRequest['messages'] = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: input.task },
    ];
    if (extraContext) msgs.splice(1, 0, { role: 'assistant', content: extraContext });

    const request: ChatRequest = {
      model: 'auto',
      messages: msgs,
      temperature: 0.3,
      maxTokens: 512,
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

    router.emit('agent:info:response', this.name, input.sessionId, { taskId });
    yield { type: 'result', output: response };
    yield { type: 'done' };
  }

  async stop(): Promise<void> {}

  async health(): Promise<HealthStatus> {
    return { status: 'healthy', lastCheck: new Date() };
  }
}
