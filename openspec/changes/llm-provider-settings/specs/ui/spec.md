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
**And** при следующем запросе используется указанный провайдер

## Scenario: Добавление нового провайдера

**Given** пользователь нажал «+ Add Provider»
**When** вводит name, baseURL, apiKey и сохраняет
**Then** провайдер добавляется в LLMRouter
**And** его модели появляются в общем dropdown
**And** событие `ui:llm:provider:added` эмитится

## Scenario: Удаление провайдера

**Given** есть настроенный провайдер
**When** пользователь нажимает «Remove»
**Then** провайдер удаляется из LLMRouter
**And** его модели исчезают из dropdown
**And** событие `ui:llm:provider:removed` эмитится

## Scenario: Проверка подключения

**Given** настроен провайдер
**When** пользователь нажимает «Test»
**Then** вызывается `llm:pingProvider`
**And** отображается статус: 🟢 healthy / 🔴 unhealthy
**And** показывается latency в ms

## Scenario: Модель недоступна

**Given** выбранная модель стала недоступна (провайдер offline)
**When** происходит LLM-запрос
**Then** LLMRouter fallback на следующий провайдер
**And** в UI показывается предупреждение
