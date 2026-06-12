# Tasks: audio-device-selection

- [ ] 1. Добавить IPC-обработчики `audio:getDevices`, `audio:setInput`, `audio:setOutput` в `electron/main.cjs`
- [ ] 2. Расширить `preload.cjs` методами `getAudioDevices()`, `setAudioInput()`, `setAudioOutput()`
- [ ] 3. Добавить UI-элементы в `electron/renderer/index.html`: два `<select>` для ввода/вывода + кнопка обновления
- [ ] 4. Добавить стили для новых элементов в тёмной теме
- [ ] 5. Добавить логику в renderer: загрузка устройств при старте, обработка выбора, обновление списка
- [ ] 6. Расширить `SessionSettings` полями `audioInput` / `audioOutput`
- [ ] 7. Интегрировать выбор устройства ввода в `VoicePipeline` (STT)
- [ ] 8. Добавить события `ui:audio:input:changed`, `ui:audio:output:changed` в таксономию
- [ ] 9. Протестировать: выбор устройства, fallback на default, обновление списка
