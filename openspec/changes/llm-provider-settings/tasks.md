# Tasks: llm-provider-settings

- [ ] 1. Расширить `LLMRouter`: `getAllModels()`, `addProvider()`, `removeProvider()`, `pingProvider()`, `setActiveModel()`
- [ ] 2. Расширить `SessionSettings`: `activeModel`, `llmProviders[]`
- [ ] 3. Добавить IPC-обработчики в `electron/main.cjs`
- [ ] 4. Расширить `preload.cjs` методами LLM settings
- [ ] 5. Добавить UI: модальное окно настроек + dropdown `provider:model` в header
- [ ] 6. Добавить события `ui:llm:*` в таксономию events.ts
- [ ] 7. Интегрировать `activeModel` в voice pipeline
- [ ] 8. Протестировать: добавление/удаление провайдера, выбор модели, ping
