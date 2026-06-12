# Design: audio-device-selection

## Technical Approach

Используем стандартный Web API `navigator.mediaDevices.enumerateDevices()` в renderer process для получения списка аудиоустройств. Выбор устройства сохраняется в session settings и применяется при следующем захвате/воспроизведении аудио.

## Architecture

```
┌─────────────────────────────────────────────────────┐
│  Renderer (index.html)                               │
│  ┌───────────────────────────────────────────────┐  │
│  │ Header                                          │  │
│  │  [🎤 Input ▼]  [🔊 Output ▼]  [🔄 Refresh]    │  │
│  └───────────────────────────────────────────────┘  │
│                      │ voiceAPI.*()                  │
│                      ▼                               │
│  Preload (preload.cjs)                               │
│  ┌───────────────────────────────────────────────┐  │
│  │ window.voiceAPI.getAudioDevices()              │  │
│  │ window.voiceAPI.setAudioInput(deviceId)        │  │
│  │ window.voiceAPI.setAudioOutput(deviceId)       │  │
│  └───────────────────────────────────────────────┘  │
└──────────────────────┬──────────────────────────────┘
                       │ IPC
┌──────────────────────▼──────────────────────────────┐
│  Main Process (main.cjs)                             │
│  ┌───────────────────────────────────────────────┐  │
│  │ ipcMain.handle('audio:getDevices', ...)         │  │
│  │ ipcMain.handle('audio:setInput', ...)           │  │
│  │ ipcMain.handle('audio:setOutput', ...)          │  │
│  └───────────────────────────────────────────────┘  │
│                      │                               │
│                      ▼                               │
│  Session.settings.audioInput / audioOutput           │
└─────────────────────────────────────────────────────┘
```

## IPC Channels

| Channel | Direction | Payload | Response |
|---------|-----------|---------|----------|
| `audio:getDevices` | Renderer → Main | — | `{ inputs: AudioDevice[], outputs: AudioDevice[] }` |
| `audio:setInput` | Renderer → Main | `{ deviceId: string }` | `{ success: boolean }` |
| `audio:setOutput` | Renderer → Main | `{ deviceId: string }` | `{ success: boolean }` |

## Data Types

```typescript
interface AudioDevice {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'audiooutput';
}
```

## UI Layout

```
┌─────────────────────────────────────────────────────────────┐
│ Voice Agent OS    [🎤 Default Mic ▼] [🔊 Speakers ▼] [🔄]  │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  (chat area)                                                 │
│                                                              │
├─────────────────────────────────────────────────────────────┤
│  [Mic]  [Type a message...                    ]  [Send]     │
└─────────────────────────────────────────────────────────────┘
```

## Event Taxonomy (new events)

```
ui:audio:input:changed     # Пользователь выбрал устройство ввода
ui:audio:output:changed    # Пользователь выбрал устройство вывода
ui:audio:devices:refreshed # Список устройств обновлён
```

## Session Settings Extension

```typescript
interface SessionSettings {
  // ... existing fields
  audioInput: string;   // deviceId или 'default'
  audioOutput: string;  // deviceId или 'default'
}
```

## Device Selection Flow

```
1. App start → enumerateDevices() → populate dropdowns
2. User selects device → setAudioInput(deviceId)
3. Main process stores in session.settings.audioInput
4. Next voice capture uses selected deviceId
5. If device unavailable → fallback to 'default'
```

## Error Handling

- Если `enumerateDevices()` возвращает пустые списки → показать «No devices found»
- Если выбранное устройство недоступно → fallback на 'default' + уведомление в UI
- Если пользователь не дал разрешение на микрофон → показать подсказку
