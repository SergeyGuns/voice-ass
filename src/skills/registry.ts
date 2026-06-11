// src/skills/registry.ts — Skills registry with lazy-loading

import { mkdirSync, existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, basename } from 'path';
import type { SkillRef } from '../core/models.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';

const SKILLS_DIR = join(process.cwd(), 'skills');

interface SkillManifest {
  name: string;
  version: string;
  description: string;
  triggers: {
    keywords: string[];
    patterns: string[];
    intents: string[];
  };
  dependencies: string[];
  requiredAgents: string[];
  implementation: {
    type: 'prompt' | 'agent' | 'hybrid';
    agentName?: string;
    filePath: string;
  };
  metadata: {
    author: string;
    category: string;
    tags: string[];
  };
}

export class SkillsRegistry {
  private skills = new Map<string, SkillManifest>();
  private loaded = new Map<string, string>(); // name -> SKILL.md content

  constructor() {
    mkdirSync(SKILLS_DIR, { recursive: true });
    this.scan();
  }

  scan(): void {
    router.emit('skills:registry:list', 'SkillsRegistry', 'system', {});

    if (!existsSync(SKILLS_DIR)) return;

    const dirs = readdirSync(SKILLS_DIR).filter(d => {
      const stat = statSync(join(SKILLS_DIR, d));
      return stat.isDirectory();
    });

    for (const dir of dirs) {
      const manifestPath = join(SKILLS_DIR, dir, 'SKILL.md');
      if (!existsSync(manifestPath)) continue;

      try {
        const content = readFileSync(manifestPath, 'utf-8');
        const manifest = this.parseManifest(dir, content);
        this.skills.set(manifest.name, manifest);
        getLogger().debug({ skill: manifest.name }, 'Skill registered');
      } catch (e: any) {
        getLogger().warn({ skill: dir, error: e.message }, 'Failed to parse skill');
      }
    }

    getLogger().info({ count: this.skills.size }, 'Skills registry scanned');
  }

  match(query: string): SkillRef[] {
    router.emit('skills:match', 'SkillsRegistry', 'system', { query });

    const results: SkillRef[] = [];
    const q = query.toLowerCase();
    const entries = Array.from(this.skills.entries());

    for (const [name, skill] of entries) {
      let score = 0;

      // Keyword match
      for (const kw of skill.triggers.keywords) {
        if (q.includes(kw.toLowerCase())) score += 2;
      }

      // Pattern match
      for (const pattern of skill.triggers.patterns) {
        try {
          const re = new RegExp(pattern, 'i');
          if (re.test(q)) score += 3;
        } catch { /* skip invalid regex */ }
      }

      // Intent match
      for (const intent of skill.triggers.intents) {
        if (q.includes(intent.toLowerCase())) score += 4;
      }

      if (score > 0) {
        results.push({
          name: skill.name,
          version: skill.version,
          description: skill.description,
          filePath: skill.implementation.filePath,
          type: skill.implementation.type,
          agentName: skill.implementation.agentName,
        });
      }
    }

    results.sort((a, b) => {
      const scoreA = this.calcScore(a.name, q);
      const scoreB = this.calcScore(b.name, q);
      return scoreB - scoreA;
    });

    router.emit('skills:match:result', 'SkillsRegistry', 'system', {
      query,
      matches: results.length,
    });

    return results;
  }

  private calcScore(name: string, query: string): number {
    const skill = this.skills.get(name);
    if (!skill) return 0;
    let score = 0;
    for (const kw of skill.triggers.keywords) {
      if (query.includes(kw.toLowerCase())) score += 2;
    }
    return score;
  }

  load(name: string): string | null {
    if (this.loaded.has(name)) {
      return this.loaded.get(name)!;
    }

    const skill = this.skills.get(name);
    if (!skill) return null;

    try {
      const content = readFileSync(skill.implementation.filePath, 'utf-8');
      this.loaded.set(name, content);
      router.emit('skills:loaded', 'SkillsRegistry', 'system', { name, length: content.length });
      return content;
    } catch (e: any) {
      getLogger().warn({ skill: name, error: e.message }, 'Failed to load skill');
      return null;
    }
  }

  list(): SkillRef[] {
    return Array.from(this.skills.values()).map(s => ({
      name: s.name,
      version: s.version,
      description: s.description,
      filePath: s.implementation.filePath,
      type: s.implementation.type,
      agentName: s.implementation.agentName,
    }));
  }

  register(skill: SkillManifest): void {
    this.skills.set(skill.name, skill);
    router.emit('skills:registry:register', 'SkillsRegistry', 'system', { name: skill.name });
  }

  private parseManifest(dir: string, content: string): SkillManifest {
    // Parse YAML frontmatter from SKILL.md
    const frontmatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---/);
    let meta: any = {};

    if (frontmatterMatch) {
      const lines = frontmatterMatch[1].split('\n');
      for (const line of lines) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim();
        const value = line.slice(colonIdx + 1).trim().replace(/^["']|["']$/g, '');
        meta[key] = value;
      }
    }

    return {
      name: meta.name || dir,
      version: meta.version || '1.0.0',
      description: meta.description || '',
      triggers: {
        keywords: meta.keywords ? meta.keywords.split(',').map((s: string) => s.trim()) : [],
        patterns: meta.patterns ? meta.patterns.split(',').map((s: string) => s.trim()) : [],
        intents: meta.intents ? meta.intents.split(',').map((s: string) => s.trim()) : [],
      },
      dependencies: meta.dependencies ? meta.dependencies.split(',').map((s: string) => s.trim()) : [],
      requiredAgents: meta.requiredAgents ? meta.requiredAgents.split(',').map((s: string) => s.trim()) : [],
      implementation: {
        type: meta.type || 'prompt',
        agentName: meta.agentName,
        filePath: join(SKILLS_DIR, dir, 'SKILL.md'),
      },
      metadata: {
        author: meta.author || 'system',
        category: meta.category || 'general',
        tags: meta.tags ? meta.tags.split(',').map((s: string) => s.trim()) : [],
      },
    };
  }
}
