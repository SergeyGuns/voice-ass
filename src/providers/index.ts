// src/providers/index.ts — Provider factory and exports

import { OpenAICompatibleProvider } from './openai-compatible.js';
import { LLMRouter } from './router.js';
import type { LLMProvider } from './types.js';
import type { ProviderConfig } from '../core/models.js';
import { getLogger } from '../core/logger.js';

export { OpenAICompatibleProvider } from './openai-compatible.js';
export { LLMRouter } from './router.js';
export type { LLMProvider, ChatRequest, ChatChunk, ModelInfo, ProviderConfig } from './types.js';

export function createDefaultRouter(): LLMRouter {
  const router = new LLMRouter();
  const log = getLogger();

  // OpenRouter
  if (process.env.OPENROUTER_API_KEY) {
    router.register(new OpenAICompatibleProvider({
      name: 'openrouter',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: process.env.OPENROUTER_API_KEY,
      models: ['qwen/qwen3-8b:free', 'nvidia/nemotron-3-8b:free', 'google/gemini-2.0-flash:free'],
      defaultModel: 'qwen/qwen3-8b:free',
      timeout: 60000,
      maxRetries: 3,
    }));
    log.info('OpenRouter provider configured');
  }

  // LM Studio
  if (process.env.LM_STUDIO_BASE_URL) {
    router.register(new OpenAICompatibleProvider({
      name: 'lmstudio',
      baseURL: process.env.LM_STUDIO_BASE_URL,
      apiKey: process.env.LM_STUDIO_API_KEY || 'lm-studio',
      models: [process.env.LM_STUDIO_MODEL || 'qwen/qwen3-coder-next'],
      defaultModel: process.env.LM_STUDIO_MODEL || 'qwen/qwen3-coder-next',
      timeout: 300000,
      maxRetries: 5,
    }));
    log.info('LM Studio provider configured');
  }

  // Ollama
  if (process.env.OLLAMA_BASE_URL) {
    router.register(new OpenAICompatibleProvider({
      name: 'ollama',
      baseURL: process.env.OLLAMA_BASE_URL,
      apiKey: 'ollama',
      models: [process.env.OLLAMA_MODEL || 'qwen3-coder-next'],
      defaultModel: process.env.OLLAMA_MODEL || 'qwen3-coder-next',
    }));
    log.info('Ollama provider configured');
  }

  // OpenAI
  if (process.env.OPENAI_API_KEY) {
    router.register(new OpenAICompatibleProvider({
      name: 'openai',
      baseURL: 'https://api.openai.com/v1',
      apiKey: process.env.OPENAI_API_KEY,
      models: ['gpt-4o', 'gpt-4o-mini', 'o1', 'o1-mini'],
      defaultModel: 'gpt-4o',
    }));
    log.info('OpenAI provider configured');
  }

  return router;
}
