# Proposal: audio-visualizer

## Intent

Добавить в header Electron UI визуализацию уровней входящего (микрофон) и исходящий (динамик/TTS) аудио в реальном времени. Пользователь видит что устройства работают и звук захватывается/воспроизводится.

## Scope

**In scope:**
- 8-полосный спектральный визуализатор для входящего звука (красный градиент)
- 8-полосный спектральный визуализатор для исходящего звука (зелёный градиент)
- Использование Web Audio API (`AnalyserNode` + `getByteFrequencyData`)
- Запуск визуализации при нажатии кнопки Mic, остановка при отпускании
- Переключение источника при смене микрофона в dropdown
- Плавная анимация через `requestAnimationFrame`

**Out of scope:**
- Визуализация формы волны (waveform) — фаза 2
- Запись и воспроизведение визуализации — фаза 2
- Настройка количества полос — фаза 2

## Approach

1. Создать `AudioContext` + два `AnalyserNode` (input/output)
2. При нажатии Mic: `getUserMedia()` → `createMediaStreamSource()` → `connect(analyser)`
3. `requestAnimationFrame` цикл: `getByteFrequencyData()` → обновление height полосок
4. При отпускании Mic: `cancelAnimationFrame`, сброс полосок
5. При смене микрофона: пересоздание `MediaStreamSource` с новым `deviceId`

## Affected Components

- `electron/renderer/index.html` — HTML + CSS + JS для визуализатора

## Rollback Plan

Удалить HTML-элемент `.audio-visualizer`, CSS стили `.viz-*`, JS функции `initAudioVisualizer`, `startInputVisualization`, `startOutputVisualization`, `startVizLoop`, `stopVizLoop`.
