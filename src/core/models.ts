// src/core/models.ts — Data models

export interface ProviderConfig {
  name: string;
  baseURL: string;
  apiKey: string;
  models: string[];
  defaultModel: string;
  timeout?: number;
  maxRetries?: number;
  enabled?: boolean;
}

export interface Request {
  id: string;
  sessionId: string;
  timestamp: Date;
  source: 'voice' | 'text' | 'skill';
  content: {
    text: string;
    audio?: Buffer;
    mimeType?: string;
  };
  contextSnapshot: {
    activeAgent?: string;
    currentTask?: string[];
    memoryTokens: number;
    skillsLoaded: string[];
  };
}

export interface Session {
  id: string;
  status: 'active' | 'idle' | 'closed' | 'error';
  createdAt: Date;
  updatedAt: Date;
  lastActivityAt: Date;
  participants: {
    user: UserProfile;
    agents: string[];
  };
  history: {
    messages: Message[];
    agentTransitions: AgentTransition[];
    errorLog: SessionError[];
  };
  context: SessionContext;
  memory: {
    sessionFile: string;
    longTermRefs: string[];
    tokenCount: number;
  };
  settings: SessionSettings;
}

export interface UserProfile {
  name: string;
  preferences: Record<string, string>;
}

export interface SessionContext {
  currentTopic?: string;
  activeTask?: string;
  taskStack: string[];
  variables: Record<string, unknown>;
  loadedSkills: string[];
  agentStates: Record<string, AgentState>;
}

export interface AgentState {
  status: 'idle' | 'running' | 'waiting' | 'error' | 'done';
  currentStep?: string;
  progress: number;
  lastEvent?: string;
  retryCount: number;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'agent' | 'error';
  content: string;
  timestamp: Date;
  agentName?: string;
  metadata?: {
    audioDuration?: number;
    llmModel?: string;
    llmProvider?: string;
    tokenUsage?: TokenUsage;
  };
}

export interface AgentTransition {
  fromAgent: string;
  toAgent: string;
  reason: string;
  timestamp: Date;
}

export interface SessionError {
  code: string;
  message: string;
  agent?: string;
  timestamp: Date;
  recovered: boolean;
  strategy?: string;
}

export interface SessionSettings {
  llmProvider: string;
  llmModel: string;
  voiceEnabled: boolean;
  logLevel: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
  audioInput: string;
  audioOutput: string;
  activeModel: string;
  llmProviders: ProviderConfig[];
}

export interface AgentContext {
  session: Session;
  request: Request;
  workingMemory: MemoryFragment[];
  availableSkills: SkillRef[];
  constraints: {
    maxSteps: number;
    timeoutMs: number;
    maxTokens: number;
    allowedActions: string[];
  };
  execution: {
    stepCount: number;
    startTime: Date;
    parentTaskId?: string;
    childTaskIds: string[];
  };
}

export interface MemoryFragment {
  source: 'session' | 'longterm' | 'skill';
  content: string;
  relevance: number;
  timestamp: Date;
  sourceRef: string;
}

export interface Result {
  id: string;
  taskId: string;
  agentName: string;
  sessionId: string;
  timestamp: Date;
  status: 'success' | 'partial' | 'error' | 'cancelled' | 'needs-human';
  output: {
    text: string;
    data?: unknown;
    artifacts?: Artifact[];
  };
  metrics: {
    durationMs: number;
    tokenUsage: TokenUsage;
    stepsExecuted: number;
    llmCalls: number;
    toolCalls: number;
  };
  error?: {
    code: string;
    message: string;
    recoverable: boolean;
    suggestedAction?: string;
  };
  followup?: {
    suggestedAgents: string[];
    suggestedActions: string[];
    needsUserInput: boolean;
  };
}

export interface Artifact {
  type: 'file' | 'url' | 'data';
  path?: string;
  url?: string;
  data?: unknown;
  mimeType: string;
  description: string;
}

export interface TokenUsage {
  prompt: number;
  completion: number;
  total: number;
}

export interface SkillRef {
  name: string;
  version: string;
  description: string;
  filePath: string;
  type: 'prompt' | 'agent' | 'hybrid';
  agentName?: string;
}

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
