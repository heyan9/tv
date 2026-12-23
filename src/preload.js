const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', { info: () => ipcRenderer.invoke('info'), firewall: () => ipcRenderer.invoke('firewall'), setAuto: (v) => ipcRenderer.invoke('auto', v) });
