# Data Models

## Request

Входящий запрос от пользователя.

```typescript
interface Request {
  id: string;                    // UUID v4
  sessionId: string;             // Ссылка на сессию
  timestamp: Date;
  
  source: 'voice' | 'text' | 'skill';
  
  // Содержимое
  content: {
    text: string;                // Текстовое содержимое
    audio?: AudioBuffer;         // Исходное аудио (если voice)
    mimeType?: string;           // MIME тип аудио
  };
  
  // Контекст на момент запроса
  contextSnapshot: {
    activeAgent?: string;
    currentTask?: string[];
    memoryTokens: number;
    skillsLoaded: string[];
  };
}
```

## Session

Разговорная сессия — единица взаимодействия.

```typescript
interface Session {
  id: string;                    // UUID v4
  status: 'active' | 'idle' | 'closed' | 'error';
  createdAt: Date;
  updatedAt: Date;
  lastActivityAt: Date;
  
  // Участники
  participants: {
    user: UserProfile;
    agents: string[];            // Список агентов, участвующих в сессии
  };
  
  // История
  history: {
    messages: Message[];          // Все сообщения в сессии
    agentTransitions: AgentTransition[];
    errorLog: SessionError[];
  };
  
  // Контекст
  context: SessionContext;
  
  // Память
  memory: {
    sessionFile: string;         // Путь к markdown файлу сессии
    longTermRefs: string[];      // Ссылки на долгосрочную память
    tokenCount: number;
  };
  
  // Настройки
  settings: {
    llmProvider: string;
    llmModel: string;
    voiceEnabled: boolean;
    logLevel: LogLevel;
  };
}

interface SessionContext {
  currentTopic?: string;
  activeTask?: string;
  taskStack: string[];           // Стек задач (вложенные)
  variables: Record<string, unknown>;  // Переменные контекста
  loadedSkills: string[];        // Загруженные навыки
  agentStates: Record<string, AgentState>;
}

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'agent' | 'error';
  content: string;
  timestamp: Date;
  agentName?: string;             // Если от агента
  metadata?: {
    audioDuration?: number;
    llmModel?: string;
    llmProvider?: string;
    tokenUsage?: TokenUsage;
  };
}

interface AgentTransition {
  fromAgent: string;
  toAgent: string;
  reason: string;
  timestamp: Date;
}

interface SessionError {
  code: string;
  message: string;
  agent?: string;
  timestamp: Date;
  recovered: boolean;
  strategy?: string;
}
```

## AgentContext

Контекст, передаваемый агенту при выполнении.

```typescript
interface AgentContext {
  session: Session;
  request: Request;
  
  // Что агент знает
  workingMemory: MemoryFragment[];
  availableSkills: SkillRef[];
  
  // Ограничения
  constraints: {
    maxSteps: number;
    timeoutMs: number;
    maxTokens: number;
    allowedActions: string[];
  };
  
  // Состояние выполнения
  execution: {
    stepCount: number;
    startTime: Date;
    parentTaskId?: string;        // Для вложенных задач
    childTaskIds: string[];
  };
}

interface MemoryFragment {
  source: 'session' | 'longterm' | 'skill';
  content: string;
  relevance: number;             // 0-1, для приоритизации
  timestamp: Date;
  sourceRef: string;             // Путь к файлу или ID
}

interface AgentState {
  status: 'idle' | 'running' | 'waiting' | 'error' | 'done';
  currentStep?: string;
  progress: number;              // 0-1
  lastEvent?: string;
  retryCount: number;
}
```

## Result

Результат выполнения агентом задачи.

```typescript
interface Result {
  id: string;
  taskId: string;
  agentName: string;
  sessionId: string;
  timestamp: Date;
  
  status: 'success' | 'partial' | 'error' | 'cancelled' | 'needs-human';
  
  // Содержимое результата
  output: {
    text: string;                // Текстовый результат
    data?: unknown;              // Структурированные данные
    artifacts?: Artifact[];      // Созданные файлы/объекты
  };
  
  // Метаданные
  metrics: {
    durationMs: number;
    tokenUsage: TokenUsage;
    stepsExecuted: number;
    llmCalls: number;
    toolCalls: number;
  };
  
  // Если ошибка
  error?: {
    code: string;
    message: string;
    recoverable: boolean;
    suggestedAction?: string;
  };
  
  // Следующие шаги
  followup?: {
    suggestedAgents: string[];
    suggestedActions: string[];
    needsUserInput: boolean;
  };
}

interface Artifact {
  type: 'file' | 'url' | 'data';
  path?: string;
  url?: string;
  data?: unknown;
  mimeType: string;
  description: string;
}

interface TokenUsage {
  prompt: number;
  completion: number;
  total: number;
}
```

## Skill

```typescript
interface Skill {
  name: string;
  version: string;
  description: string;
  
  // Триггеры для lazy-loading
  triggers: {
    keywords: string[];
    patterns: RegExp[];
    intents: string[];
  };
  
  // Зависимости
  dependencies: string[];        // Другие навыки
  requiredAgents: string[];      // Агенты, нужные для работы
  
  // Реализация
  implementation: {
    type: 'prompt' | 'agent' | 'hybrid';
    promptTemplate?: string;     // Если prompt-based
    agentName?: string;          // Если agent-based
    filePath: string;            // Путь к SKILL.md
  };
  
  // Метаданные
  metadata: {
    author: string;
    category: string;
    tags: string[];
  };
}
```

## Event

Базовое событие event bus.

```typescript
interface VoiceAgentEvent {
  id: string;                    // UUID
  type: EventType;               // Из таксономии выше
  timestamp: Date;
  source: string;                // Кто эмитировал
  sessionId: string;
  
  payload: Record<string, unknown>;
  
  // Для трассировки
  trace: {
    correlationId: string;       // Связанные события
    parentEventId?: string;      // Родительское событие
    depth: number;               // Глубина вложенности
  };
}

type EventType =
  // Voice
  | 'voice:input:ready'
  | 'voice:input:transcribed'
  | 'voice:output:start'
  | 'voice:output:chunk'
  | 'voice:output:end'
  | 'voice:interrupt'
  // Core
  | 'core:orchestrator:route'
  | 'core:orchestrator:plan'
  | 'core:orchestrator:execute'
  | 'core:orchestrator:done'
  | 'core:orchestrator:error'
  | 'core:llm:request'
  | 'core:llm:response'
  | 'core:llm:stream'
  | 'core:llm:error'
  | 'core:llm:fallback'
  // Agents
  | 'agent:register'
  | 'agent:start'
  | 'agent:progress'
  | 'agent:result'
  | 'agent:error'
  | 'agent:done'
  | 'agent:stop'
  // Memory
  | 'memory:session:load'
  | 'memory:session:save'
  | 'memory:session:create'
  | 'memory:longterm:search'
  | 'memory:longterm:read'
  | 'memory:longterm:append'
  // Skills
  | 'skills:registry:list'
  | 'skills:registry:register'
  | 'skills:load'
  | 'skills:loaded'
  | 'skills:match'
  | 'skills:match:result'
  // Session
  | 'session:create'
  | 'session:destroy'
  | 'session:activate'
  | 'session:context:update'
  | 'session:timeout'
  // Error
  | 'error:detected'
  | 'error:handled'
  | 'error:unhandled'
  | 'error:retry'
  | 'error:circuit:open'
  | 'error:circuit:close'
  // UI
  | 'ui:message:in'
  | 'ui:message:out'
  | 'ui:voice:start'
  | 'ui:voice:stop'
  | 'ui:status:update'
  | 'ui:error:show';
```
