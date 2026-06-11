// electron/preload.cjs — Electron preload script

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('voiceAPI', {
  startVoice: () => ipcRenderer.invoke('voice:start'),
  stopVoice: () => ipcRenderer.invoke('voice:stop'),
  sendMessage: (message) => ipcRenderer.invoke('chat:send', message),

  onVoiceEvent: (callback) => {
    ipcRenderer.on('voice:event', (event, data) => callback(data));
  },
  onChatEvent: (callback) => {
    ipcRenderer.on('chat:event', (event, data) => callback(data));
  },
});
