const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('deltaDesktop', {
  installUpdate: (url) => ipcRenderer.invoke('delta-update', url),
  onUpdateProgress: (cb) => { ipcRenderer.removeAllListeners('delta-update-progress'); ipcRenderer.on('delta-update-progress', (_e, p) => { try { cb(p); } catch (e) {} }); }
});
