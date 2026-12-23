const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', { info: () => ipcRenderer.invoke('info'), setAuto: (v) => ipcRenderer.invoke('auto', v) });
