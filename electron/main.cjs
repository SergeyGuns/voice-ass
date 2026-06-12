// electron/main.cjs — Electron main process

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow = null;

// Audio device settings (stored per-session in memory)
let audioSettings = {
  input: 'default',
  output: 'default',
};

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

// Export for use by voice pipeline
module.exports = { audioSettings };
