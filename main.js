const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const OcrService = require('./services/ocr-service');
const FoundryLocal = require('./services/foundry-local');

let mainWindow;
const ocrService = new OcrService();
const foundryLocal = new FoundryLocal();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    show: true,
    center: true,
    frame: false,
    transparent: false,
    backgroundColor: '#202020',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#202020',
      symbolColor: '#ffffff',
      height: 48
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    icon: path.join(__dirname, 'renderer', 'assets', 'logo.ico')
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// IPC Handlers
ipcMain.handle('select-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'bmp', 'tiff'] }
    ]
  });
  if (!result.canceled && result.filePaths.length > 0) {
    const filePath = result.filePaths[0];
    const data = fs.readFileSync(filePath);
    return {
      path: filePath,
      name: path.basename(filePath),
      data: data.toString('base64'),
      mimeType: `image/${path.extname(filePath).slice(1)}`
    };
  }
  return null;
});

ipcMain.handle('load-sample-label', async (event, sampleName) => {
  const samplePath = path.join(__dirname, 'renderer', 'assets', 'sample-labels', `${sampleName}.json`);
  if (fs.existsSync(samplePath)) {
    const data = JSON.parse(fs.readFileSync(samplePath, 'utf8'));
    return data;
  }
  return null;
});

ipcMain.handle('get-sample-labels', async () => {
  const labelsDir = path.join(__dirname, 'renderer', 'assets', 'sample-labels');
  const files = fs.readdirSync(labelsDir).filter(f => f.endsWith('.json'));
  return files.map(f => f.replace('.json', ''));
});

ipcMain.handle('save-work-order', async (event, workOrder) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: `work-order-${workOrder.id}.json`,
    filters: [
      { name: 'JSON Files', extensions: ['json'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (!result.canceled) {
    fs.writeFileSync(result.filePath, JSON.stringify(workOrder, null, 2));
    return result.filePath;
  }
  return null;
});

ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('ocr-initialize', async () => {
  try {
    const result = await ocrService.initialize();
    console.log('[OCR] Initialized:', result.engine, '| Bridge:', ocrService.bridgeScript);
    return result;
  } catch (e) {
    console.error('[OCR] Init failed:', e.message);
    throw e;
  }
});

ipcMain.handle('ocr-process-image', async (event, imageData) => {
  try {
    return await ocrService.processImage(imageData);
  } catch (e) {
    console.error('[OCR] Process failed:', e.message);
    throw e;
  }
});

ipcMain.handle('ocr-process-label', async (event, labelData) => {
  return await ocrService.processLabelData(labelData);
});

ipcMain.handle('foundry-initialize', async () => {
  return await foundryLocal.initialize();
});

ipcMain.handle('foundry-run-diagnosis', async (event, ocrResults) => {
  return await foundryLocal.runDiagnosticPipeline(ocrResults);
});

ipcMain.handle('set-theme', (event, theme) => {
  const isDark = theme === 'dark';
  mainWindow.setTitleBarOverlay({
    color: isDark ? '#202020' : '#ffffff',
    symbolColor: isDark ? '#ffffff' : '#000000'
  });
});
