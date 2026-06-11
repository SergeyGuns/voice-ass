// src/memory/memory-agent.ts — Markdown-based memory system

import { mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync } from 'fs';
import { join, basename } from 'path';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';
import type { MemoryFragment } from '../core/models.js';

const LONGTERM_DIR = join(process.cwd(), 'memory', 'longterm');

export class MemoryAgent {
  constructor() {
    mkdirSync(LONGTERM_DIR, { recursive: true });
  }

  searchLongTerm(query: string): MemoryFragment[] {
    router.emit('memory:longterm:search', 'MemoryAgent', 'system', { query });

    const fragments: MemoryFragment[] = [];
    const terms = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);

    try {
      const files = readdirSync(LONGTERM_DIR).filter(f => f.endsWith('.md'));

      for (const file of files) {
        const content = readFileSync(join(LONGTERM_DIR, file), 'utf-8');
        const lines = content.split('\n');
        let contextBuffer: string[] = [];

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].toLowerCase();
          const matchCount = terms.filter(t => line.includes(t)).length;

          if (matchCount > 0) {
            const contextStart = Math.max(0, i - 3);
            const contextEnd = Math.min(lines.length, i + 4);
            const context = lines.slice(contextStart, contextEnd).join('\n');

            fragments.push({
              source: 'longterm',
              content: context,
              relevance: matchCount / terms.length,
              timestamp: new Date(),
              sourceRef: `memory/longterm/${file}`,
            });
          }
        }
      }
    } catch (e: any) {
      getLogger().warn({ error: e.message }, 'Long-term search failed');
    }

    // Sort by relevance
    fragments.sort((a, b) => b.relevance - a.relevance);

    router.emit('memory:longterm:read', 'MemoryAgent', 'system', {
      query,
      results: fragments.length,
    });

    return fragments.slice(0, 5); // Top 5
  }

  appendLongTerm(topic: string, content: string): void {
    const file = join(LONGTERM_DIR, `${topic}.md`);

    let existing = '';
    if (existsSync(file)) {
      existing = readFileSync(file, 'utf-8');
    }

    const entry = existing
      ? `${existing}\n---\n\n${content}\n`
      : `# ${topic}\n\n${content}\n`;

    writeFileSync(file, entry);
    router.emit('memory:longterm:append', 'MemoryAgent', 'system', { topic, length: content.length });
    getLogger().debug({ topic }, 'Long-term memory appended');
  }

  consolidate(sessionFile: string, topics: string[]): void {
    try {
      if (!existsSync(sessionFile)) return;
      const content = readFileSync(sessionFile, 'utf-8');

      for (const topic of topics) {
        // Extract relevant sections for each topic
        const lines = content.split('\n');
        const relevantLines: string[] = [];
        let capture = false;

        for (const line of lines) {
          if (line.toLowerCase().includes(topic.toLowerCase())) {
            capture = true;
          }
          if (capture) {
            relevantLines.push(line);
            if (line === '---') {
              capture = false;
            }
          }
        }

        if (relevantLines.length > 0) {
          this.appendLongTerm(topic, relevantLines.join('\n'));
        }
      }

      router.emit('memory:longterm:consolidate', 'MemoryAgent', 'system', {
        sessionFile,
        topics,
      });
    } catch (e: any) {
      getLogger().warn({ error: e.message }, 'Memory consolidation failed');
    }
  }

  loadSession(sessionFile: string): string {
    router.emit('memory:session:load', 'MemoryAgent', 'system', { file: sessionFile });

    if (!existsSync(sessionFile)) return '';
    return readFileSync(sessionFile, 'utf-8');
  }
}
