// src/index.ts — Entry point

import { createLogger, getLogger } from './core/logger.js';
import { router } from './core/event-router.js';
import { SessionManager } from './core/session-manager.js';
import { MemoryAgent } from './memory/memory-agent.js';
import { SkillsRegistry } from './skills/registry.js';
import { agentRegistry } from './agents/registry.js';
import { Orchestrator } from './agents/orchestrator.js';
import { OSAgent } from './agents/os-agent.js';
import { WebAgent } from './agents/web-agent.js';
import { InfoAgent } from './agents/info-agent.js';
import { ErrorAgent } from './agents/error-agent.js';
import { createDefaultRouter } from './providers/index.js';
import { VoicePipeline } from './voice/pipeline.js';
import { WhisperAPI } from './voice/stt.js';
import { OpenAITTS } from './voice/tts.js';

const logLevel = process.env.LOG_LEVEL || 'INFO';
createLogger(logLevel);
const log = getLogger();

log.info('Voice Agent OS starting...');

// Initialize providers (LLMRouter wraps multiple providers)
const llmRouter = createDefaultRouter();
if (llmRouter.getProviderNames().length === 0) {
  log.warn('No LLM providers configured. Set OPENROUTER_API_KEY, LM_STUDIO_BASE_URL, OLLAMA_BASE_URL, or OPENAI_API_KEY');
} else {
  log.info({ providers: llmRouter.getProviderNames() }, 'LLM providers ready');
}

// Initialize core components
const sessionManager = new SessionManager();
const memoryAgent = new MemoryAgent();
const skillsRegistry = new SkillsRegistry();

// Register agents — pass the router (it implements the same chat/complete interface)
const orchestrator = new Orchestrator(llmRouter);
const osAgent = new OSAgent(llmRouter);
const webAgent = new WebAgent(llmRouter);
const infoAgent = new InfoAgent(llmRouter);
const errorAgent = new ErrorAgent();

agentRegistry.register(orchestrator);
agentRegistry.register(osAgent);
agentRegistry.register(webAgent);
agentRegistry.register(infoAgent);
agentRegistry.register(errorAgent);

log.info({ agents: agentRegistry.list().map(a => a.name) }, 'Agents registered');

// Create default session
const session = sessionManager.create(
  { name: 'user', preferences: {} },
  { llmProvider: 'openrouter', llmModel: 'auto', voiceEnabled: true, logLevel: 'INFO' }
);

log.info({ sessionId: session.id }, 'Default session created');

// Initialize voice pipeline (if STT/TTS keys available)
let voicePipeline: VoicePipeline | null = null;
if (process.env.OPENAI_API_KEY) {
  const stt = new WhisperAPI({ apiKey: process.env.OPENAI_API_KEY });
  const tts = new OpenAITTS({ apiKey: process.env.OPENAI_API_KEY, voice: 'alloy' });
  voicePipeline = new VoicePipeline({ stt, tts, orchestrator });
  voicePipeline.setSession(session);
  log.info('Voice pipeline initialized (OpenAI STT + TTS)');
} else if (process.env.OPENROUTER_API_KEY) {
  // OpenRouter supports LLM but not TTS — initialize without voice
  log.info('Voice pipeline: OpenRouter has no TTS. Set OPENAI_API_KEY for full voice.');
}

// Session timeout checker (every 60s)
setInterval(() => sessionManager.checkTimeouts(), 60000);

// Graceful shutdown
process.on('SIGINT', () => {
  log.info('Shutting down...');
  sessionManager.destroy(session.id);
  process.exit(0);
});

log.info('Voice Agent OS initialized');

export {
  llmRouter,
  sessionManager,
  memoryAgent,
  skillsRegistry,
  agentRegistry,
  orchestrator,
  osAgent,
  webAgent,
  infoAgent,
  errorAgent,
  router,
  voicePipeline,
};
