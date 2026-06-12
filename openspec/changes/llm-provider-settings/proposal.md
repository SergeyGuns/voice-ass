# Proposal: llm-provider-settings

## Intent

Добавить в UI единый выпадающий список всех доступных LLM моделей всех настроенных провайдеров в формате `{provider}:{model}`. Пользователь выбирает конкретную модель, приложение определяет провайдера автоматически. Поддержка добавления нескольких провайдеров с несколькими моделями каждый.

## Scope

**In scope:**
- Метод `getAllModels()` в LLMRouter — возвращает `{ provider, model, displayName }[]`
- Единий dropdown `provider:model` в UI вместо отдельных селектов
- Поля настройки для каждого провайдера: API key, base URL
- Кнопка «+ Добавить провайдера»
- Кнопка «Проверить подключение» (ping) для каждого провайдера
- Индикатор статуса (healthy/unhealthy/loading)
- Сохранение конфигурации провайдеров в session settings
- Hot-swap: применение без перезапуска

**Out of scope:**
- Настройка temperature/maxTokens в UI (фаза 2)
- Профили конфигураций (фаза 2)
- Auto-discovery провайдеров (фаза 2)

## Approach

1. Расширить `LLMRouter` методом `getAllModels()` и `addProvider()` / `removeProvider()`
2. Расширить `SessionSettings` массивом `llmProviders`
3. Модальное окно настроек в renderer с таблицей провайдеров
4. IPC: `llm:getAllModels`, `llm:getProviders`, `llm:addProvider`, `llm:removeProvider`, `llm:setActiveModel`, `llm:pingProvider`
5. При выборе модели из dropdown — парсить `provider:model`, использовать нужного провайдера

## Affected Components

- `src/providers/router.ts` — getAllModels(), addProvider(), removeProvider()
- `src/core/models.ts` — расширение SessionSettings
- `electron/main.cjs` — новые IPC-обработчики
- `electron/preload.cjs` — новые методы API
- `electron/renderer/index.html` — UI панель настроек + dropdown модели

## Rollback Plan

Удалить UI-панель, IPC-обработчики, новые методы LLMRouter, дополнительные поля SessionSettings.
