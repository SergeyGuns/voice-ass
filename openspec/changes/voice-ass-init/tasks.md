# Tasks: voice-ass-init

## Phase 1: Project Scaffolding

- [ ] 1.1 Initialize Electron + React + TypeScript project
- [ ] 1.2 Set up Node.js backend structure with ESM modules
- [ ] 1.3 Configure pino logging system with level-based file output
- [ ] 1.4 Set up build pipeline (esbuild or tsx for dev, tsc for prod)
- [ ] 1.5 Create project directory structure (src/, agents/, skills/, memory/, logs/)
- [ ] 1.6 Add .env configuration (dev/prod, log levels, API keys)

## Phase 2: Event System

- [ ] 2.1 Implement EventRouter with typed events
- [ ] 2.2 Implement event validation against taxonomy
- [ ] 2.3 Implement event correlation (correlationId, parentEventId)
- [ ] 2.4 Implement event filtering for subscribers
- [ ] 2.5 Implement backpressure handling
- [ ] 2.6 Write tests for EventRouter (emission, subscription, filtering)
- [ ] 2.7 Write tests for event correlation chains

## Phase 3: Data Models

- [ ] 3.1 Implement TypeScript interfaces: Request, Session, AgentContext, Result
- [ ] 3.2 Implement SessionManager (create, load, save, destroy)
- [ ] 3.3 Implement Message and History types
- [ ] 3.4 Implement Artifact and TokenUsage types
- [ ] 3.5 Write tests for all data models (serialization, validation)

## Phase 4: LLM Provider Layer

- [ ] 4.1 Implement LLMProvider interface
- [ ] 4.2 Implement OpenAI-compatible provider (base class)
- [ ] 4.3 Implement OpenRouter provider
- [ ] 4.4 Implement LM Studio provider (local, Windows host)
- [ ] 4.5 Implement Ollama provider (local)
- [ ] 4.6 Implement provider fallback chain
- [ ] 4.7 Implement circuit breaker per provider
- [ ] 4.8 Write tests for provider abstraction (mock server)

## Phase 5: Agent Framework

- [ ] 5.1 Implement Agent interface and base class
- [ ] 5.2 Implement agent registry
- [ ] 5.3 Implement Orchestrator agent
- [ ] 5.4 Implement intent classification / routing logic
- [ ] 5.5 Implement agent execution with event emission
- [ ] 5.6 Implement agent interruption (stop signal)
- [ ] 5.7 Write tests for Orchestrator routing

## Phase 6: Memory System

- [ ] 6.1 Implement Session Memory (markdown file read/write)
- [ ] 6.2 Implement Long-term Memory (topic-based markdown files)
- [ ] 6.3 Implement full-text search index (Lunr.js or SQLite FTS5)
- [ ] 6.4 Implement Memory-Agent
- [ ] 6.5 Implement memory consolidation on session close
- [ ] 6.6 Implement context injection (relevance scoring)
- [ ] 6.7 Write tests for memory CRUD and search

## Phase 7: Skills System

- [ ] 7.1 Implement Skills registry with directory scanning
- [ ] 7.2 Implement skill matching (keyword/pattern/intent)
- [ ] 7.3 Implement lazy-loading (read SKILL.md on demand)
- [ ] 7.4 Implement standard skill set (core:orchestrate, core:memory, core:error-handler)
- [ ] 7.5 Implement skill hot-reload
- [ ] 7.6 Write tests for skill matching and loading

## Phase 8: OS-Agent

- [ ] 8.1 Implement OS-Agent with Agent interface
- [ ] 8.2 Implement sandbox CLI execution
- [ ] 8.3 Implement command validation (allowlist, dangerous command rejection)
- [ ] 8.4 Implement stdout/stderr capture
- [ ] 8.5 Write tests for file operations in sandbox

## Phase 9: Web-Agent

- [ ] 9.1 Implement Web-Agent with Playwright integration
- [ ] 9.2 Implement DOM extraction (markdown conversion)
- [ ] 9.3 Implement action generation (click, type, navigate)
- [ ] 9.4 Implement headless browser lifecycle management
- [ ] 9.5 Write tests for web navigation and extraction

## Phase 10: Error-Agent

- [ ] 10.1 Implement Error-Agent
- [ ] 10.2 Implement retry strategy with exponential backoff
- [ ] 10.3 Implement circuit breaker per agent/provider
- [ ] 10.4 Implement fallback routing
- [ ] 10.5 Implement human-in-the-loop for unrecoverable errors
- [ ] 10.6 Write tests for all recovery strategies

## Phase 11: Voice Pipeline

- [ ] 11.1 Implement audio capture (Electron + Web Audio API)
- [ ] 11.2 Implement VAD (Silero VAD via WASM)
- [ ] 11.3 Implement STT integration (Whisper local or API)
- [ ] 11.4 Implement TTS integration (OpenAI/ElevenLabs/local)
- [ ] 11.5 Implement streaming TTS (start before LLM finishes)
- [ ] 11.6 Implement barge-in (user interrupts assistant)
- [ ] 11.7 Write tests for voice pipeline (mock audio)

## Phase 12: Electron UI

- [ ] 12.1 Implement main process (window, IPC, tray)
- [ ] 12.2 Implement renderer: chat interface
- [ ] 12.3 Implement renderer: voice controls (mic button, level indicator)
- [ ] 12.4 Implement renderer: settings panel
- [ ] 12.5 Implement IPC bridge between renderer and backend
- [ ] 12.6 Implement UI event handlers (ui:message:in, ui:voice:start, etc.)

## Phase 13: Info-Agent

- [ ] 13.1 Implement Info-Agent
- [ ] 13.2 Implement weather integration (free API)
- [ ] 13.3 Implement time/date queries
- [ ] 13.4 Write tests for Info-Agent

## Phase 14: Integration & Polish

- [ ] 14.1 End-to-end test: voice → STT → Orchestrator → OS-Agent → TTS
- [ ] 14.2 End-to-end test: text → Orchestrator → Web-Agent → response
- [ ] 14.3 End-to-end test: error recovery (LLM timeout → fallback → retry)
- [ ] 14.4 Performance: measure TTFT, optimize pipeline
- [ ] 14.5 Security: audit OS-agent sandbox, command validation
- [ ] 14.6 Documentation: API docs, architecture guide
