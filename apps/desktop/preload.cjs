const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('moodmdUpdater', {
  getAppInfo: () => ipcRenderer.invoke('moodmd:get-app-info'),
  checkForUpdates: () => ipcRenderer.invoke('moodmd:check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('moodmd:download-update'),
  quitAndInstall: () => ipcRenderer.invoke('moodmd:quit-and-install'),
  onStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('moodmd:updater-status', listener);
    return () => {
      ipcRenderer.removeListener('moodmd:updater-status', listener);
    };
  },
});
