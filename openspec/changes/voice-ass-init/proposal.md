# Proposal: voice-ass-init

## Intent

Создать ядро Voice Agent OS — кроссплатформенного голосового мультиагентного помощника с Electron UI, Node.js/TypeScript backend, локальным/облачным LLM и event-driven архитектурой. Система строится по принципу Spec-Driven Development: все решения задокументированы до написания кода.

## Scope

**In scope:**
- Electron desktop app (UI слой)
- Node.js TypeScript backend с event-driven коммуникацией между слоями
- LLM провайдеры совместимые с OpenAI API (локальные и облачные)
- Мультиагентная архитектура: Orchestrator, OS-Agent, Web-Agent, Info-Agent, Memory-Agent, Error-Agent
- Markdown-based память: сессионная + долгосрочная с поиском
- Система навыков (skills): стандартный набор + реестр с lazy-loading
- Multi-level логирование с файловым выводом в DEBUG режиме
- real-time voice pipeline: VAD → STT → Orchestrator → LLM → TTS (streaming)
- Обработка ошибок через выделенный Error-Agent
- Модели данных: Request, Session, AgentContext, Result

**Out of scope:**
- Mobile приложения (iOS/Android)
- Telegram/Discord интеграции (фаза 2)
- Плагины сторонних разработчиков (фаза 2)
- Kubernetes/Docker деплой (фаза 2)
- Fine-tuning моделей

## Approach

Итеративная разработка по принципу SDD:
1. Спроектировать архитектуру и модели данных (этот change)
2. Реализовать core event bus и багровый каркас
3. Последовательно реализовывать агентов один за другим
4. Интегрировать voice pipeline
5. Electron UI поверх backend

Референсы: Hermes Agent (memory, skills, multi-provider), OpenClaw (gateway, events, multi-channel), Azure GenAI Design Patterns (MAS, RAG, routing).
