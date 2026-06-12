# voice-ass

Voice Agent OS — multimodal multi-agent voice assistant with Electron UI.

## Tech Stack

| Layer | Technology |
|-------|------------|
| **UI** | Electron 34, vanilla HTML/CSS/JS (no framework) |
| **Language** | TypeScript 5.7 (ESM, `esModuleInterop`) |
| **Runtime** | Node.js 22+ |
| **Architecture** | 4-layer event-driven (Interface → Orchestrator → Agents → Environment) |
| **LLM** | Multi-provider via OpenAI-compatible API (OpenRouter, LM Studio, Ollama, OpenAI) |
| **Routing** | LLMRouter with circuit breaker + fallback chain |
| **Logging** | Pino 9 (structured JSON logs) |
| **Search** | Lunr.js + lunr-languages (local full-text search for memory) |
| **Browser automation** | Playwright (WebAgent) |
| **Testing** | Node.js native test runner (`node --test`) via `npx tsx --test` |
| **Package manager** | npm |

## STT / TTS — Providers & APIs

### Speech-to-Text (STT)

| Provider | Class | API Endpoint | Requirements |
|----------|-------|-------------|--------------|
| **OpenAI Whisper** | `WhisperAPI` | `POST /v1/audio/transcriptions` | `OPENAI_API_KEY` |
| **Local Whisper** | `WhisperLocal` | `POST /inference` | Local server (whisper.cpp, port 8080) |
| **OpenRouter Whisper** | `OpenRouterWhisper` | `POST /v1/chat/completions` | `OPENROUTER_API_KEY` |
| **Local backend** | `LocalSTT` | `POST /stt` | `LOCAL_VOICE_BACKEND` env (default `http://localhost:3210`) |

### Text-to-Speech (TTS)

| Provider | Class | API Endpoint | Requirements |
|----------|-------|-------------|--------------|
| **OpenAI TTS** | `OpenAITTS` | `POST /v1/audio/speech` | `OPENAI_API_KEY` |
| **ElevenLabs** | `ElevenLabsTTS` | `POST /v1/text-to-speech/{voiceId}/stream` | `ELEVENLABS_API_KEY` |
| **Local backend** | `LocalTTS` | `POST /tts` | `LOCAL_VOICE_BACKEND` env (whisper.cpp + edge-tts) |

### Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `OPENAI_API_KEY` | OpenAI API key for Whisper + TTS | `sk-...` |
| `OPENROUTER_API_KEY` | OpenRouter API key | `sk-or-...` |
| `ELEVENLABS_API_KEY` | ElevenLabs API key | `el-...` |
| `LM_STUDIO_BASE_URL` | LM Studio server URL | `http://172.27.128.1:1234` |
| `OLLAMA_BASE_URL` | Ollama server URL | `http://localhost:11434` |
| `LOCAL_VOICE_BACKEND` | Local STT/TTS server | `http://localhost:3210` |
| `LOG_LEVEL` | Pino log level | `DEBUG`, `INFO`, `WARN`, `ERROR` |
| `DEV` | Enable dev mode (load from localhost:3000) | `true` |

## Project Structure

```
voice-ass/
├── electron/                  # Electron main process + renderer
│   ├── main.cjs              # Main process (IPC handlers, window)
│   ├── preload.cjs           # Preload script (contextBridge)
│   └── renderer/
│       └── index.html        # UI (header, chat, input, visualizer, modals)
├── src/
│   ├── index.ts              # Entry point (bootstraps all components)
│   ├── core/                 # Framework: events, router, models, logger, session
│   │   ├── events.ts         # Event type taxonomy
│   │   ├── event-router.ts   # Typed event bus
│   │   ├── models.ts         # Data models (Session, ProviderConfig, etc.)
│   │   ├── logger.ts         # Pino logger factory
│   │   └── session-manager.ts # Session lifecycle
│   ├── agents/               # Agent implementations
│   │   ├── orchestrator.ts   # Central intent classifier + router
│   │   ├── os-agent.ts       # OS command execution
│   │   ├── web-agent.ts      # Web browsing (Playwright)
│   │   ├── info-agent.ts     # Information queries
│   │   ├── error-agent.ts    # Error recovery
│   │   ├── types.ts          # Agent interface
│   │   └── registry.ts       # Agent registry
│   ├── providers/            # LLM providers
│   │   ├── router.ts         # LLMRouter (multi-provider, circuit breaker)
│   │   ├── openai-compatible.ts # OpenAI-compatible provider base
│   │   ├── types.ts          # Provider interfaces
│   │   └── index.ts          # Provider factory
│   ├── voice/                # Voice pipeline
│   │   ├── pipeline.ts       # VoicePipeline (STT → Orchestrator → TTS)
│   │   ├── stt.ts            # STT providers (WhisperAPI, WhisperLocal, etc.)
│   │   ├── tts.ts            # TTS providers (OpenAITTS, ElevenLabsTTS)
│   │   ├── local-backend.ts  # Local STT/TTS backend client
│   │   └── types.ts          # Voice types
│   ├── memory/               # Long-term memory
│   │   └── memory-agent.ts   # Markdown-based memory storage + Lunr search
│   └── skills/               # Skill system
│       ├── registry.ts       # Skill discovery via SKILL.md files
│       └── types.ts          # Skill types
├── backend/                  # Optional local STT/TTS server
│   └── server.js             # ONNX Whisper + edge-tts server
├── tests/                    # Test suites
│   ├── core/                 # Unit tests (event-router, models)
│   ├── integration/          # Integration tests (orchestrator)
│   └── voice/                # Voice pipeline tests
└── openspec/                 # Spec-driven development
    ├── config.yaml           # OpenSpec config
    ├── changes/              # Active + archived changes
    │   ├── voice-ass-init/   # Initial project setup
    │   ├── audio-device-selection/ # Audio device UI
    │   ├── llm-provider-settings/  # Multi-provider LLM settings
    │   └── audio-visualizer/ # Audio level visualizer
    └── specs/                # Source of truth (current system behavior)
```

## How to Run

### Prerequisites

- Node.js 22+
- npm 10+
- (Optional) Electron for desktop app
- (Optional) Local STT/TTS backend at `http://localhost:3210`

### Install

```bash
npm install
```

### Run Backend (Node.js voice agent)

```bash
# Development (with auto-reload)
npm run dev

# Production
npm run build
node dist/index.js
```

### Run Electron App (desktop UI)

```bash
# Production (bundled renderer)
npm start

# Development (load from localhost:3000)
DEV=true npm start
```

To build the Electron app, use a packager like `electron-builder` or `electron-forge` (not yet configured).

### Environment Setup

```bash
# Minimal — use OpenRouter for LLM, no voice
export OPENROUTER_API_KEY=sk-or-...

# Full — local LLM + voice
export LM_STUDIO_BASE_URL=http://172.27.128.1:1234
export LOCAL_VOICE_BACKEND=http://localhost:3210

# Or use OpenAI
export OPENAI_API_KEY=sk-...
```

## Testing

```bash
# Run all tests
npm test

# Run specific test file
npx tsx --test tests/core/event-router.test.ts

# Run with watch mode
npx tsx --test --watch tests/core/*.test.ts
```

Tests use Node.js native test runner (`node --test`) via `npx tsx --test` for TypeScript support.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Electron UI (renderer/index.html)                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐    │
│  │ Header    │  │ Chat     │  │ Input    │  │ Settings │    │
│  │ - LLM     │  │ messages │  │ area     │  │ modal    │    │
│  │ - Audio   │  │          │  │ - text   │  │          │    │
│  │ - Viz     │  │          │  │ - mic    │  │          │    │
│  └─────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘   │
│        │  IPC (contextBridge)       │              │         │
├────────┼────────────────────────────┼──────────────┼─────────┤
│  Electron Main (main.cjs)           │              │         │
│  ┌─────┴────────────────────────────┴──────────────┴─────┐   │
│  │  IPC handlers: voice:*, chat:*, audio:*, llm:*        │   │
│  └────────────────────────┬───────────────────────────────┘   │
├───────────────────────────┼───────────────────────────────────┤
│  Backend (src/index.ts)   │                                   │
│  ┌────────────────────────┴───────────────────────────────┐   │
│  │  LLMRouter ──► Orchestrator ──► Agents (OS/Web/Info)  │   │
│  │       │                │                               │   │
│  │       ▼                ▼                               │   │
│  │  Providers        VoicePipeline                       │   │
│  │  (OpenRouter,     (STT → Orchestrator → TTS)          │   │
│  │   LM Studio,                                           │   │
│  │   Ollama, ...)     SessionManager + MemoryAgent        │   │
│  └────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘

Event-driven communication via EventRouter:
  pattern: {layer}:{domain}:{action}[:{qualifier}]
  examples: core:llm:request, ui:audio:input:changed, agent:os:command
```

## Spec-Driven Development

This project uses [OpenSpec](https://github.com/Fission-AI/OpenSpec) for spec-driven development.

### Active Changes

| Change | Description | Status |
|--------|-------------|--------|
| `voice-ass-init` | Initial project architecture and core | ✅ Archived |
| `audio-device-selection` | Audio input/output device selection UI | ✅ Implemented |
| `llm-provider-settings` | Multi-provider LLM settings with unified model selector | ✅ Implemented |
| `audio-visualizer` | Audio level visualizer for input/output | ✅ Implemented |

### SDD Workflow

```bash
# 1. Create a new change (proposal → design → specs → tasks)
npx @fission-ai/openspec change new <change-name>

# 2. Implement tasks from tasks.md

# 3. Review with AI assistant

# 4. Archive completed change
npx @fission-ai/openspec archive <change-name>
```

Each change folder contains:
- `proposal.md` — What and why
- `design.md` — Technical approach, data model, IPC, UI layout
- `specs/` — Behavior specs (Given/When/Then)
- `tasks.md` — Checklist of implementation tasks
