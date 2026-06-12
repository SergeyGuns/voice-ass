# Design: llm-provider-settings

## Data Model

### ProviderConfig (extended)

```typescript
interface ProviderConfig {
  name: string;           // 'openrouter', 'lmstudio', 'ollama', 'openai', etc.
  baseURL: string;
  apiKey: string;
  models: string[];       // ['qwen/qwen3-8b:free', 'nvidia/nemotron-3-8b:free', ...]
  defaultModel: string;
  timeout?: number;
  maxRetries?: number;
  enabled?: boolean;      // можно отключить без удаления
}
```

### SessionSettings (extended)

```typescript
interface SessionSettings {
  // ... existing fields
  activeModel: string;           // 'openrouter:qwen/qwen3-8b:free'
  llmProviders: ProviderConfig[]; // массив всех настроенных провайдеров
}
```

## LLMRouter Extensions

```typescript
class LLMRouter {
  // Получить все модели всех провайдеров
  getAllModels(): Array<{ provider: string; model: string; displayName: string }>

  // Добавить/удалить провайдера на лету
  addProvider(config: ProviderConfig): void
  removeProvider(name: string): void

  // Получить список провайдеров
  getProviders(): ProviderConfig[]

  // Ping конкретного провайдера
  pingProvider(name: string): Promise<boolean>

  // Установить активную модель
  setActiveModel(providerModel: string): void
}
```

## UI Layout

### Header (compact)

```
┌─────────────────────────────────────────────────────────────────────┐
│ Voice Agent OS  [⚙️]  [🎤 Mic ▼] [🔊 Out ▼] [🔄]                  │
│              └─ клик открывает модальное окно настроек              │
└─────────────────────────────────────────────────────────────────────┘
```

### Settings Modal

```
┌─────────────────────────────────────────────────────────────┐
│ ⚙️ LLM Settings                                    [✕]      │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│ Active Model: [openrouter:qwen/qwen3-8b:free          ▼]   │
│               [🔄 Refresh] [✓ Test]                         │
│                                                             │
│ ── Providers ────────────────────────────────────────────── │
│                                                             │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ OpenRouter  [🟢]  [base URL]  [API key]  [✕ Remove]    │ │
│ │   Models: qwen/qwen3-8b:free, nvidia/nemotron-3-8b     │ │
│ └─────────────────────────────────────────────────────────┘ │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ LM Studio   [🟡]  [base URL]  [API key]  [✕ Remove]    │ │
│ │   Models: qwen/qwen3-coder-next                         │ │
│ └─────────────────────────────────────────────────────────┘ │
│                                                             │
│ [+ Add Provider]                                            │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│                                    [Cancel]  [Save]         │
└─────────────────────────────────────────────────────────────┘
```

## IPC Channels

| Channel | Direction | Payload | Response |
|---------|-----------|---------|----------|
| `llm:getAllModels` | R → M | — | `{ models: [{provider, model, displayName}] }` |
| `llm:getProviders` | R → M | — | `{ providers: ProviderConfig[] }` |
| `llm:addProvider` | R → M | `ProviderConfig` | `{ success, error? }` |
| `llm:removeProvider` | R → M | `{ name: string }` | `{ success }` |
| `llm:setActiveModel` | R → M | `{ model: string }` | `{ success }` |
| `llm:pingProvider` | R → M | `{ name: string }` | `{ success, latencyMs }` |

## Flow

### Загрузка списка моделей
```
1. Renderer opens settings modal
2. → llm:getAllModels
3. LLMRouter.getAllModels() → собирает от всех провайдеров
4. → [{ provider: 'openrouter', model: 'qwen/qwen3-8b:free', displayName: 'OpenRouter: qwen/qwen3-8b:free' }, ...]
5. Renderer заполняет dropdown
```

### Выбор модели
```
1. User selects 'openrouter:qwen/qwen3-8b:free'
2. → llm:setActiveModel({ model: 'openrouter:qwen/qwen3-8b:free' })
3. LLMRouter парсит provider из строки
4. При следующем chat() используется нужный провайдер
```

### Добавление провайдера
```
1. User clicks '+ Add Provider'
2. Вводит name, baseURL, apiKey, models
3. → llm:addProvider(config)
4. LLMRouter.addProvider() → создаёт OpenAICompatibleProvider
5. → llm:pingProvider() для проверки
6. Список моделей обновляется
```

## Event Taxonomy (new)

```
ui:llm:model:changed       # Пользователь выбрал модель
ui:llm:provider:added      # Добавлен новый провайдер
ui:llm:provider:removed    # Провайдер удалён
ui:llm:settings:opened     # Открыто окно настроек
ui:llm:settings:closed     # Закрыто окно настроек
```
