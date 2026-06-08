const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  selectImage: () => ipcRenderer.invoke('select-image'),
  loadSampleLabel: (name) => ipcRenderer.invoke('load-sample-label', name),
  getSampleLabels: () => ipcRenderer.invoke('get-sample-labels'),
  saveWorkOrder: (workOrder) => ipcRenderer.invoke('save-work-order', workOrder),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  ocrInitialize: () => ipcRenderer.invoke('ocr-initialize'),
  ocrProcessImage: (imageData) => ipcRenderer.invoke('ocr-process-image', imageData),
  ocrProcessLabel: (labelData) => ipcRenderer.invoke('ocr-process-label', labelData),
  foundryInitialize: () => ipcRenderer.invoke('foundry-initialize'),
  foundryRunDiagnosis: (ocrResults) => ipcRenderer.invoke('foundry-run-diagnosis', ocrResults),
  setTheme: (theme) => ipcRenderer.invoke('set-theme', theme)
});
