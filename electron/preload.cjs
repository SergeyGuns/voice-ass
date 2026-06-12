// electron/preload.cjs — Electron preload script

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('voiceAPI', {
  startVoice: () => ipcRenderer.invoke('voice:start'),
  stopVoice: () => ipcRenderer.invoke('voice:stop'),
  sendMessage: (message) => ipcRenderer.invoke('chat:send', message),

  // Audio device management
  getAudioDevices: () => ipcRenderer.invoke('audio:getDevices'),
  setAudioInput: (deviceId) => ipcRenderer.invoke('audio:setInput', deviceId),
  setAudioOutput: (deviceId) => ipcRenderer.invoke('audio:setOutput', deviceId),

  // LLM management
  getAllModels: () => ipcRenderer.invoke('llm:getAllModels'),
  getProviders: () => ipcRenderer.invoke('llm:getProviders'),
  addProvider: (config) => ipcRenderer.invoke('llm:addProvider', config),
  removeProvider: (name) => ipcRenderer.invoke('llm:removeProvider', name),
  setActiveModel: (model) => ipcRenderer.invoke('llm:setActiveModel', model),
  pingProvider: (name) => ipcRenderer.invoke('llm:pingProvider', name),

  onVoiceEvent: (callback) => {
    ipcRenderer.on('voice:event', (event, data) => callback(data));
  },
  onChatEvent: (callback) => {
    ipcRenderer.on('chat:event', (event, data) => callback(data));
  },
});

