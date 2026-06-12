# Spec: llm-provider-settings — UI Layer

## Scenario: Пользователь видит список всех моделей

**Given** настроены 2 провайдера: OpenRouter (3 модели) и LM Studio (1 модель)
**When** пользователь открывает dropdown выбора модели
**Then** видит 4 элемента формата `provider:model`
**And** текущая активная модель отмечена как выбранная

## Scenario: Пользователь выбирает модель

**Given** в dropdown отображаются модели
**When** пользователь выбирает `openrouter:qwen/qwen3-8b:free`
**Then** вызов `llm:setActiveModel` с полной строкой
**And** событие `ui:llm:model:changed` эмитится
**And** `LLMRouter.setActiveModel()` сохраняет выбор
**And** `session.settings.activeModel` обновляется
**And** при следующем запросе используется указанный провайдер

## Scenario: Orchestrator использует активную модель

**Given** выбрана модель `openrouter:qwen/qwen3-8b:free`
**When** пользователь отправляет сообщение (voice или text)
**Then** Orchestrator вызывает `llmRouter.getActiveModel()` или читает `session.settings.activeModel`
**And** chat request отправляется с `model: 'openrouter:qwen/qwen3-8b:free'`
**And** LLMRouter определяет провайдера по имени до первого `:`

## Scenario: Добавление нового провайдера

**Given** пользователь нажал «+ Add Provider» в модальном окне
**When** вводит name, baseURL, apiKey, models и сохраняет
**Then** вызывается `llm:addProvider` с конфигурацией
**And** `LLMRouter.addProvider()` создаёт `OpenAICompatibleProvider` и регистрирует его
**And** его модели появляются в общем dropdown
**And** событие `ui:llm:provider:added` эмитится
**And** новый провайдер доступен для выбора без перезапуска (hot-swap)

## Scenario: Удаление провайдера

**Given** есть настроенный провайдер
**When** пользователь нажимает «Remove»
**Then** вызывается `llm:removeProvider` с именем провайдера
**And** `LLMRouter.removeProvider()` удаляет провайдер и его модели
**And** его модели исчезают из dropdown
**And** событие `ui:llm:provider:removed` эмитится
**And** если активная модель была от этого провайдера — fallback на первого доступного

## Scenario: Проверка подключения

**Given** настроен провайдер
**When** пользователь нажимает «Ping»
**Then** вызывается `llm:pingProvider` с именем провайдера
**And** `LLMRouter.pingProvider()` делает health check провайдера
**And** отображается статус: 🟢 healthy / 🔴 unhealthy
**And** показывается latency в ms

## Scenario: Модель недоступна (fallback)

**Given** выбранная модель стала недоступна (провайдер offline)
**When** происходит LLM-запрос
**Then** LLMRouter circuit breaker обнаруживает failure
**And** происходит fallback на следующий провайдер в цепочке
**And** в UI показывается предупреждение о fallback
**And** после CIRCUIT_COOLDOWN (60s) circuit breaker переходит в half-open

## Scenario: Список провайдеров в модальном окне

**Given** пользователь открывает LLM Settings (⚙️)
**When** модальное окно загружается
**Then** вызывается `llm:getProviders` и `llm:getAllModels`
**And** для каждого провайдера отображается карточка: имя, статус, модели, кнопки Ping/Remove
**And** список моделей в dropdown обновляется

## Scenario: Модель отображается в UI

**Given** настроен хотя бы один провайдер
**When** рендерер загружает страницу (init)
**Then** вызывается `llm:getAllModels`
**And** dropdown `llmModel` заполняется элементами `provider:model`
**And** выбранная модель отмечена как selected
