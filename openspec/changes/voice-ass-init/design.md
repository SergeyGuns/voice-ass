# Design: voice-ass-init

## Technical Approach

Event-driven архитектура с 4 слоями. Коммуникация между слоями через typed event bus (Node.js EventEmitter + кастомный EventRouter). Каждый слой — отдельный модуль с интерфейсом. LLM провайдеры абстрагированы через единый OpenAI-совместимый интерфейс. Агенты реализуют единый Agent Interface.

## Tech Stack

| Компонент | Технология |
|-----------|-----------|
| UI | Electron + React + TypeScript |
| Backend | Node.js + TypeScript (ESM) |
| Event Bus | Node.js EventEmitter + custom EventRouter |
| LLM | OpenAI API compatible (любой провайдер) |
| Memory | Markdown файлы + полнотекстовый поиск ( SQLite FTS5 / Lunr.js ) |
| Voice STT | Whisper (локальный или API) |
| Voice TTS | OpenAI TTS / ElevenLabs / локальный |
| VAD | Silero VAD (WebAssembly) |
| Browser | Playwright (headless) |
| Logging | pino (multi-level, file transport в DEBUG) |
| Тесты | node:test (native) |

## Architecture Decisions

### Decision: Event-Driven между слоями
**Chosen:** Typed event bus с namespaced events
**Reason:** Слабое связывание, масштабируемость, простота отладки. Hermes Agent и OpenClaw используют event-driven подходы. Легко добавлять новые агенты без изменения ядра.

### Decision: Markdown для памяти
**Chosen:** Markdown файлы вместо базы данных
**Reason:** Человекочитаемость, простота отладки, версионирование через git. Подтверждено опытом Hermes Agent (memory/notes как markdown). ChromaDB — опционально для RAG в фазе 2.

### Decision: Skills с lazy-loading
**Chosen:** Реестр навыков + загрузка по запросу
**Reason:** Экономия контекста LLM. Оркестратор загружает только нужные навыки. Подтверждено Hermes Agent (skills загружаются по trigger).

### Decision: Error-Agent вместо inline error handling
**Chosen:** Выделенный агент для обработки ошибок
**Reason:** Централизованная логика recovery, fallback, retry. Pattern из Azure GenAI Design Patterns (interruptability, corrective actions).

### Decision: Qwen3-Coder-Next как оркестратор (начальная версия)
**Chosen:** Одна модель для оркестрации и выполнения
**Reason:** Упрощение архитектуры на старте. Позможно разделить: лёгкая модель для routing + Qwen3 для complex reasoning.

## Layer Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    1. INTERFACE LAYER (Electron)             │
│  [Mic] → VAD → [STT] ──(voice:input)──→                     │
│  [Speaker] ← TTS ←──(voice:output)──                        │
│  [Chat UI] ←──(ui:message)──→                               │
└────────────────────────┬────────────────────────────────────┘
                         │ IPC (Electron)
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                2. ORCHESTRATION LAYER (Node.js)              │
│  ┌─────────────────────────────────────────────────────┐    │
│  │              EventRouter (Event Bus)                 │    │
│  │   Typed events: agent.*, voice.*, memory.*,          │    │
│  │                   skills.*, error.*, session.*        │    │
│  └──────────┬──────────────┬──────────────┬────────────┘    │
│             │              │              │                  │
│  ┌──────────▼──┐  ┌───────▼────┐  ┌──────▼───────┐         │
│  │ Orchestrator│  │ LLM Router │  │ Session Mgr  │         │
│  └─────────────┘  └────────────┘  └──────────────┘         │
└────────────────────────┬────────────────────────────────────┘
                         │ events
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                3. AGENT EXECUTION LAYER                      │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐   │
│  │ OS-Agent │ │Web-Agent │ │Info-Agent│ │ Error-Agent  │   │
│  └──────────┘ └──────────┘ └──────────┘ └──────────────┘   │
│  ┌──────────┐ ┌──────────────────────────────────────────┐  │
│  │Mem-Agent │ │         Skill Agents (lazy-loaded)       │  │
│  └──────────┘ └──────────────────────────────────────────┘  │
└────────────────────────┬────────────────────────────────────┘
                         │ events
                         ▼
┌─────────────────────────────────────────────────────────────┐
│                  4. ENVIRONMENT LAYER                        │
│  [Sandbox CLI]  [Headless Chrome]  [External APIs]          │
└─────────────────────────────────────────────────────────────┘
```

## Event Naming Convention

Формат: `layer:domain:action[:qualifier]`

### Префиксы по слоям
- `voice:*` — Interface Layer (микрофон, динамик)
- `agent:*` — Agent Execution Layer
- `core:*` — Orchestration Layer
- `session:*` — Session management
- `memory:*` — Memory operations
- `skills:*` — Skill registry/loading
- `error:*` — Error handling
- `ui:*` — Electron UI events
- `log:*` — Logging control

### Полная таксономия событий

```
# Voice Pipeline
voice:input:ready          # VAD обнаружил речь, буфер готов
voice:input:transcribed    # STT завершил распознавание
voice:output:start         # TTS начал синтез
voice:output:chunk         # Чунк аудио готов (streaming)
voice:output:end           # TTS завершил
voice:interrupt            # Пользователь перебил (barge-in)

# Orchestration
core:orchestrator:route    # Оркестратор выбрал агента
core:orchestrator:plan     # Оркестратор создал план
core:orchestrator:execute  # Запуск выполнения плана
core:orchestrator:done     # План выполнен
core:orchestrator:error    # Ошибка оркестрации
core:llm:request           # Запрос к LLM
core:llm:response          # Ответ LLM (полный)
core:llm:stream            # Чунк ответа LLM (streaming)
core:llm:error             # Ошибка LLM
core:llm:fallback          # Fallback на другую модель

# Agents
agent:register             # Агент зарегистрировался
agent:start                # Агент начал выполнение
agent:progress             # Промежуточный прогресс
agent:result               # Результат выполнения
agent:error                # Ошибка агента
agent:done                 # Агент завершил
agent:stop                 # Агент остановлен (interrupt)

# Agent-specific
agent:os:command           # OS-Agent: команда для выполнения
agent:os:result            # OS-Agent: результат команды
agent:web:navigate         # Web-Agent: навигация
agent:web:action           # Web-Agent: действие на странице
agent:web:extract          # Web-Agent: извлечение данных
agent:info:query           # Info-Agent: запрос информации
agent:info:response        # Info-Agent: ответ
agent:error:handle         # Error-Agent: обработка ошибки
agent:error:recovered      # Error-Agent: recovery выполнен
agent:error:fatal          # Error-Agent: неисправимая ошибка

# Memory
memory:session:load        # Загрузка сессии
memory:session:save        # Сохранение сессии
memory:session:create      # Новая сессия
memory:longterm:search     # Поиск в долгосрочной памяти
memory:longterm:read       # Чтение из долгосрочной памяти
memory:longterm:append     # Добавление в долгосрочную память
memory:longterm:consolidate # Консолидация (очистка/реорганизация)
memory:index:update        # Обновление поискового индекса

# Skills
skills:registry:list       # Список доступных навыков
skills:registry:register   # Регистрация нового навыка
skills:load                # Загрузка навыка в контекст
skills:loaded              # Навык загружен
skills:match               # Поиск подходящих навыков для запроса
skills:match:result        # Результат поиска навыков

# Session
session:create             # Создание сессии
session:destroy            # Уничтожение сессии
session:activate           # Активация сессии
session:context:update     # Обновление контекста сессии
session:timeout            # Таймаут сессии

# Error Handling
error:detected             # Обнаружена ошибка
error:handled              # Ошибка обработана
error:unhandled            # Необработанная ошибка
error:retry                # Retry операции
error:circuit:open         # Circuit breaker открыт
error:circuit:close        # Circuit breaker закрыт

# UI (Electron IPC)
ui:message:in              # Сообщение от пользователя (текст)
ui:message:out             # Сообщение к пользователю
ui:voice:start             # UI начал захват голоса
ui:voice:stop              # UI остановил захват
ui:voice:level             # Уровень громкости (визуализация)
ui:status:update           # Обновление статуса UI
ui:error:show              # Показать ошибку в UI
ui:settings:change         # Изменение настроек

# Logging
log:level:set              # Установка уровня логирования
log:flush                  # Принудительная запись логов
log:debug:data             # Debug-данные (только в DEBUG mode)
```

## Logging System

| Level | File Output | Console Output | Описание |
|-------|-------------|----------------|----------|
| DEBUG | ✅ Да | ✅ Да | Все события, внутреннее состояние |
| INFO | ❌ Нет | ✅ Да | Ключевые операции |
| WARN | ❌ Нет | ✅ Да | Предупреждения |
| ERROR | ❌ Нет | ✅ Да | Ошибки |

В DEBUG режиме каждый Agent пишет детальные логи в `logs/{agent-name}-{date}.jsonl`. Формат — JSON Lines для удобного парсинга.

## Agent Interface

```typescript
interface Agent {
  readonly name: string;
  readonly description: string;
  readonly capabilities: string[];
  
  execute(input: AgentInput): AsyncGenerator<AgentEvent>;
  stop(): Promise<void>;
  health(): Promise<HealthStatus>;
}

interface AgentInput {
  taskId: string;
  task: string;
  context: SessionContext;
  memory?: MemoryFragment[];
  skills?: SkillRef[];
}

type AgentEvent =
  | { type: 'thinking'; content: string }
  | { type: 'action'; action: string; params: Record<string, unknown> }
  | { type: 'tool-call'; tool: string; args: unknown }
  | { type: 'tool-result'; tool: string; result: unknown }
  | { type: 'result'; output: unknown }
  | { type: 'error'; code: string; message: string; recoverable: boolean }
  | { type: 'done' }
  | { type: 'needs-human' };
```

## Data Flow

### Voice Path (основной поток)
```
1. Mic captures audio
2. VAD detects speech → voice:input:ready
3. STT transcribes → voice:input:transcribed { text }
4. EventRouter routes → core:orchestrator:route
5. Orchestrator plans → core:orchestrator:plan
6. LLM generates → core:llm:stream (chunks)
7. TTS synthesizes → voice:output:start → voice:output:chunk (streaming)
8. Speaker plays audio
9. Orchestrator done → core:orchestrator:done
```

### Agent Task Path
```
1. User asks: "Create archive of Documents folder"
2. → voice:input:transcribed { text: "Create archive..." }
3. → core:orchestrator:route { task, context }
4. → core:llm:request { prompt, system }
5. → agent:start { agent: "OS-Agent", taskId }
6. → agent:os:command { command: "tar -czf ..." }
7. → Sandbox CLI executes
8. → agent:os:result { stdout, stderr }
9. → agent:result { output }
10. → core:orchestrator:done
11. → TTS: "Archive created successfully"
```

### Error Handling Path
```
1. Any agent emits { type: 'error' }
2. → error:detected { code, message, source }
3. → agent:error:handle { error, strategy: 'retry'|'fallback'|'human' }
4a. If retry: → error:retry → re-execute
4b. If fallback: → core:llm:fallback → try another model
4c. If human: → agent:error:fatal → ui:error:show → wait for user
5. If recovered: → agent:error:recovered → continue normal flow
```

## LLM Provider Abstraction

```typescript
interface LLMProvider {
  readonly name: string;
  readonly models: string[];
  
  chat(request: ChatRequest): AsyncGenerator<ChatChunk>;
  complete(request: ChatRequest): Promise<string>;
  
  // Health check
  ping(): Promise<boolean>;
  getModelInfo(model: string): ModelInfo;
}

interface ChatRequest {
  model: string;
  messages: Message[];
  temperature?: number;
  maxTokens?: number;
  tools?: Tool[];
  signal?: AbortSignal;
}

type ChatChunk =
  | { type: 'content'; text: string }
  | { type: 'tool-call'; id: string; name: string; args: string }
  | { type: 'done'; reason: 'stop' | 'length' | 'tool_calls' }
  | { type: 'error'; code: string; message: string };
```

Провайдеры: OpenRouter, LM Studio, Ollama, OpenAI, любой OpenAI API compatible.

## Memory Architecture

### Session Memory (краткосрочная)
- Файл: `memory/sessions/{session-id}.md`
- Содержит: весь контекст текущей сессии
- Формат: markdown с timestamp-секциями
- Живёт: до завершения сессии
- Поиск: линейный (весь файл в контексте)

### Long-term Memory (долгосрочная)
- Файл: `memory/longterm/{topic}.md` (sharded by topic/date)
- Содержит: факты, предпочтения, выводы из прошлых сессий
- Формат: структурированный markdown
- Живёт: постоянно
- Поиск: полнотекстовый поиск по индексу

### Memory Search
- Индекс: SQLite FTS5 или Lunr.js (in-browser для Electron)
- Запрос → релевантные фрагменты → в контекст оркестратора
- Session search: поиск по заголовкам и тегам сессий

## Skills System

### Standard Skill Set (загружаются всегда)
- `core:orchestrate` — базовая оркестрация
- `core:memory` — работа с памятью
- `core:error-handler` — обработка ошибок

### Registry (загружаются по запросу)
- `skill:web-search` — поиск в вебе
- `skill:web-browse` — навигация по сайтам
- `skill:file-operations` — работа с файлами
- `skill:code-execution` — выполнение кода
- `skill:weather` — погода
- `skill:calendar` — календарь

Каждый навык — папка `skills/{name}/` с:
- `SKILL.md` — описание, триггеры, инструкции
- `skill.ts` — опциональная реализация (если навык = агент)

Skills registry сканируется при старте, но содержимое загружается только когда Orchestrator определяет релевантность (skills:match).
