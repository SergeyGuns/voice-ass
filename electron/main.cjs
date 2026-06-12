// electron/main.cjs — Electron main process

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow = null;

// Audio device settings (stored per-session in memory)
let audioSettings = {
  input: 'default',
  output: 'default',
};

// LLM router instance – single shared router for the app
const { LLMRouter } = require('../src/providers/router.js');
const llmRouter = new LLMRouter();
// Register default providers (e.g., OpenRouter, LM Studio) – can be extended via IPC later
// Example placeholder registration (real config would come from session settings)
// llmRouter.addProvider({ name: 'openrouter', baseURL: 'https://openrouter.ai/api/v1', apiKey: process.env.OPENROUTER_API_KEY || '', models: ['qwen/qwen3-8b:free'], defaultModel: 'qwen/qwen3-8b:free' });

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    title: 'Voice Agent OS',
  });

  // In dev, load from local server; in prod, load bundled files
  if (process.env.DEV === 'true') {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, 'renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// ─── Voice IPC ──────────────────────────────────────────────

ipcMain.handle('voice:start', async () => {
  // TODO: Start voice capture
  return { status: 'started' };
});

ipcMain.handle('voice:stop', async () => {
  // TODO: Stop voice capture
  return { status: 'stopped' };
});

ipcMain.handle('chat:send', async (event, message) => {
  // TODO: Send to voice pipeline
  return { status: 'sent', message };
});

// ─── Audio Device IPC ───────────────────────────────────────

ipcMain.handle('audio:getDevices', async () => {
  // Renderer will use navigator.mediaDevices.enumerateDevices()
  // Main process returns current settings; renderer enumerates
  return {
    input: audioSettings.input,
    output: audioSettings.output,
  };
});

ipcMain.handle('audio:setInput', async (event, deviceId) => {
  audioSettings.input = deviceId;
  console.log(`Audio input set to: ${deviceId}`);
  return { success: true, deviceId };
});

ipcMain.handle('audio:setOutput', async (event, deviceId) => {
  audioSettings.output = deviceId;
  console.log(`Audio output set to: ${deviceId}`);
  return { success: true, deviceId };
});

// ─── LLM Settings IPC ───────────────────────────────────────

ipcMain.handle('llm:getAllModels', async () => {
  return { models: llmRouter.getAllModels() };
});

ipcMain.handle('llm:getProviders', async () => {
  return { providers: llmRouter.getProviders() };
});

ipcMain.handle('llm:addProvider', async (event, config) => {
  try {
    llmRouter.addProvider(config);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('llm:removeProvider', async (event, name) => {
  llmRouter.removeProvider(name);
  return { success: true };
});

ipcMain.handle('llm:setActiveModel', async (event, model) => {
  llmRouter.setActiveModel(model);
  return { success: true };
});

ipcMain.handle('llm:pingProvider', async (event, name) => {
  const result = await llmRouter.pingProvider(name);
  return result;
});

// Export for use by other modules (e.g., session manager)
module.exports = { audioSettings, llmRouter };
