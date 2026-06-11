// src/agents/registry.ts — Agent registry implementation

import type { Agent, AgentRegistry } from './types.js';
import { getLogger } from '../core/logger.js';
import { router } from '../core/event-router.js';

class AgentRegistryImpl implements AgentRegistry {
  private agents = new Map<string, Agent>();

  register(agent: Agent): void {
    this.agents.set(agent.name, agent);
    getLogger().info({ agent: agent.name, capabilities: agent.capabilities }, 'Agent registered');
    router.emit('agent:register', 'AgentRegistry', 'system', {
      name: agent.name,
      description: agent.description,
      capabilities: agent.capabilities,
    });
  }

  get(name: string): Agent | undefined {
    return this.agents.get(name);
  }

  list(): Agent[] {
    return Array.from(this.agents.values());
  }

  findByCapability(capability: string): Agent[] {
    return this.list().filter(a =>
      a.capabilities.some(c => c.toLowerCase().includes(capability.toLowerCase()))
    );
  }
}

export const agentRegistry = new AgentRegistryImpl();
