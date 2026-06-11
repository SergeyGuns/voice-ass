// src/core/logger.ts — Pino-based multi-level logging

import pino from 'pino';
import path from 'path';
import fs from 'fs';

const LOG_DIR = path.join(process.cwd(), 'logs');

let logger: pino.Logger;

export function createLogger(level: string = 'INFO'): pino.Logger {
  const isDebug = level === 'DEBUG';

  if (!isDebug) {
    // Non-debug: console only
    logger = pino({ level: 'info' });
    return logger;
  }

  // Debug: file + console
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }

  const date = new Date().toISOString().split('T')[0];
  const fileTransport = pino.transport({
    targets: [
      {
        target: 'pino/file',
        options: { destination: path.join(LOG_DIR, `app-${date}.jsonl`) },
        level: 'debug',
      },
      {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:standard' },
        level: 'debug',
      },
    ],
  });

  logger = pino({ level: 'debug' }, fileTransport);
  return logger;
}

export function getLogger(): pino.Logger {
  if (!logger) {
    const level = process.env.LOG_LEVEL || 'INFO';
    return createLogger(level);
  }
  return logger;
}

export function setLogLevel(level: string): void {
  if (logger) {
    logger.level = level.toLowerCase();
  }
}
