// src/index.ts — Entry point

import { createLogger, getLogger } from './core/logger.js';

const logLevel = process.env.LOG_LEVEL || 'INFO';
createLogger(logLevel);
const log = getLogger();

log.info('Voice Agent OS starting...');
log.debug('Debug mode enabled');

// TODO: Phase 2 — initialize EventRouter
// TODO: Phase 4 — initialize LLM providers
// TODO: Phase 5 — initialize Agent Framework

log.info('Voice Agent OS initialized');
