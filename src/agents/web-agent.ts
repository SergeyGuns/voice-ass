// src/agents/web-agent.ts — Web browsing and data extraction agent

import type { Agent, AgentInput, AgentEvent, HealthStatus } from './types.js';
import type { LLMProvider, ChatRequest } from '../providers/types.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';
import { randomUUID } from 'node:crypto';

const SYSTEM_PROMPT = `You are a Web Agent. Help the user find information on the web.
You have access to these actions:
- navigate(url): open a URL
- extract(selector): extract text from DOM elements
- click(selector): click an element
- type(selector, text): type into an input
- summarize: summarize the page content

Return JSON with action and params. When done, return { "action": "done", "result": "..." }`;

export class WebAgent implements Agent {
  readonly name = 'Web-Agent';
  readonly description = 'Web browsing, navigation, and data extraction';
  readonly capabilities = ['web-browsing', 'web-search', 'data-extraction'];

  private llm: LLMProvider;
  private pageContent: string = '';

  constructor(llm: LLMProvider) {
    this.llm = llm;
  }

  async *execute(input: AgentInput): AsyncGenerator<AgentEvent> {
    const taskId = randomUUID();
    router.emit('agent:start', this.name, input.sessionId, { taskId });

    yield { type: 'thinking', content: 'Planning web operation...' };

    const request: ChatRequest = {
      model: 'auto',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: input.task },
      ],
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

    let plan: any;
    try {
      plan = JSON.parse(response);
    } catch {
      // If not JSON, treat as direct answer
      yield { type: 'result', output: response };
      yield { type: 'done' };
      return;
    }

    yield { type: 'action', action: plan.action, params: plan };

    // Execute web action
    switch (plan.action) {
      case 'navigate': {
        const url = plan.url;
        yield { type: 'thinking', content: `Navigating to ${url}...` };
        router.emit('agent:web:navigate', this.name, input.sessionId, { url, taskId });

        // Fetch page content (simple HTTP fetch, no browser)
        try {
          const fetchResponse = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (VoiceAgentOS/1.0)' },
            signal: AbortSignal.timeout(10000),
          });
          const html = await fetchResponse.text();
          // Strip HTML tags for LLM context (lightweight)
          this.pageContent = html
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .slice(0, 8000);

          router.emit('agent:web:extract', this.name, input.sessionId, {
            url,
            taskId,
            contentLength: this.pageContent.length,
          });

          // Ask LLM to extract relevant info
          const extractRequest: ChatRequest = {
            model: 'auto',
            messages: [
              { role: 'system', content: 'Extract the relevant information from the web page content.' },
              { role: 'user', content: `Task: ${input.task}\n\nPage content:\n${this.pageContent.slice(0, 4000)}` },
            ],
            temperature: 0.1,
            maxTokens: 1024,
          };

          let extracted = '';
          for await (const chunk of this.llm.chat(extractRequest)) {
            if (chunk.type === 'content') extracted += chunk.text;
          }

          yield { type: 'result', output: extracted };
        } catch (error: any) {
          yield { type: 'error', code: 'FETCH_ERROR', message: error.message, recoverable: true };
        }
        break;
      }

      case 'done': {
        yield { type: 'result', output: plan.result };
        break;
      }

      default: {
        yield { type: 'result', output: plan.result || response };
      }
    }

    yield { type: 'done' };
  }

  async stop(): Promise<void> {
    this.pageContent = '';
  }

  async health(): Promise<HealthStatus> {
    return { status: 'healthy', lastCheck: new Date() };
  }
}
