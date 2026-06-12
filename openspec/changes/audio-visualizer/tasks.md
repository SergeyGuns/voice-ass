# Tasks: audio-visualizer

- [x] 1. Добавить HTML: `.audio-visualizer` с двумя группами полосок (In/Out) в header
- [x] 2. Добавить CSS: `.viz-bar`, `.input-bar`, `.output-bar`, `.active`, `.inactive`
- [x] 3. Добавить JS: `initAudioVisualizer()` — AudioContext + 2 AnalyserNode
- [x] 4. Добавить JS: `startInputVisualization(deviceId)` — getUserMedia → MediaStreamSource → Analyser
- [x] 5. Добавить JS: `startOutputVisualization()` — oscillator → Analyser (placeholder)
- [x] 6. Добавить JS: `startVizLoop()` — requestAnimationFrame + getByteFrequencyData
- [x] 7. Добавить JS: `stopVizLoop()` — cancelAnimationFrame + reset bars
- [x] 8. Override `changeInputDevice` — пересоздание stream при смене устройства
- [x] 9. Override `toggleVoice` — запуск/остановка визуализатора
- [x] 10. Вызов `initAudioVisualizer()` в `init()` при загрузке страницы
