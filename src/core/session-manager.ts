// src/core/session-manager.ts — Session lifecycle management

import { randomUUID } from 'crypto';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type { Session, SessionContext, UserProfile, SessionSettings, ProviderConfig } from './models.js';
import { getLogger } from './logger.js';
import { router } from './event-router.js';

const SESSIONS_DIR = join(process.cwd(), 'memory', 'sessions');
const ARCHIVE_DIR = join(process.cwd(), 'memory', 'archive');
const SESSION_TIMEOUT = 30 * 60 * 1000; // 30 min

export class SessionManager {
  private sessions = new Map<string, Session>();

  constructor() {
    mkdirSync(SESSIONS_DIR, { recursive: true });
    mkdirSync(ARCHIVE_DIR, { recursive: true });
  }

  create(user: UserProfile, settings?: Partial<SessionSettings>): Session {
    const id = randomUUID();
    const now = new Date();

    const session: Session = {
      id,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      lastActivityAt: now,
      participants: { user, agents: [] },
      history: { messages: [], agentTransitions: [], errorLog: [] },
      context: {
        taskStack: [],
        variables: {},
        loadedSkills: [],
        agentStates: {},
      },
      memory: {
        sessionFile: join(SESSIONS_DIR, `${id}.md`),
        longTermRefs: [],
        tokenCount: 0,
      },
      settings: {
        llmProvider: settings?.llmProvider || 'openrouter',
        llmModel: settings?.llmModel || 'auto',
        voiceEnabled: settings?.voiceEnabled ?? true,
        logLevel: settings?.logLevel || 'INFO',
        audioInput: 'default',
        audioOutput: 'default',
        activeModel: 'openrouter:qwen/qwen3-8b:free',
        llmProviders: [],
      },
    };

    // Write session file header
    const header = [
      `# Session: ${id}`,
      `User: ${user.name}`,
      `Created: ${now.toISOString()}`,
      `Status: active`,
      '',
      '---',
      '',
    ].join('\n');

    writeFileSync(session.memory.sessionFile, header);
    this.sessions.set(id, session);

    router.emit('session:create', 'SessionManager', id, { userId: user.name });
    getLogger().info({ sessionId: id, user: user.name }, 'Session created');

    return session;
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  updateContext(sessionId: string, update: Partial<SessionContext>): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    Object.assign(session.context, update);
    session.updatedAt = new Date();
    session.lastActivityAt = new Date();

    router.emit('session:context:update', 'SessionManager', sessionId, update);
  }

  addMessage(sessionId: string, message: { role: string; content: string; agentName?: string; metadata?: any }): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    const entry = {
      id: randomUUID(),
      role: message.role as any,
      content: message.content,
      timestamp: new Date(),
      agentName: message.agentName,
      metadata: message.metadata,
    };

    session.history.messages.push(entry);
    session.lastActivityAt = new Date();
    session.updatedAt = new Date();

    // Append to session file
    try {
      const line = `## [${entry.timestamp.toISOString()}] ${message.role}${message.agentName ? ` (${message.agentName})` : ''}\n\n${message.content}\n\n`;
      writeFileSync(session.memory.sessionFile, line, { encoding: 'utf-8', flag: 'a' });
    } catch (e: any) {
      getLogger().warn({ error: e.message }, 'Failed to write session file');
    }
  }

  destroy(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.status = 'closed';
    session.updatedAt = new Date();

    // Archive session file
    try {
      const archiveFile = join(ARCHIVE_DIR, `${sessionId}.md`);
      const content = readFileSync(session.memory.sessionFile, 'utf-8');
      writeFileSync(archiveFile, content);
    } catch (e: any) {
      getLogger().warn({ error: e.message }, 'Failed to archive session');
    }

    this.sessions.delete(sessionId);
    router.emit('session:destroy', 'SessionManager', sessionId, {});
    getLogger().info({ sessionId }, 'Session destroyed');
  }

  checkTimeouts(): void {
    const now = Date.now();
    const entries = Array.from(this.sessions.entries());
    for (const [id, session] of entries) {
      if (session.status === 'active' && now - session.lastActivityAt.getTime() > SESSION_TIMEOUT) {
        session.status = 'idle';
        router.emit('session:timeout', 'SessionManager', id, {
          idleMs: now - session.lastActivityAt.getTime(),
        });
        getLogger().info({ sessionId: id }, 'Session timed out (idle)');
      }
    }
  }

  list(): Session[] {
    return Array.from(this.sessions.values());
  }
}
