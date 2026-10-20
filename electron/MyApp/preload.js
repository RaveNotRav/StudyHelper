const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  chooseAppIcon: () => ipcRenderer.invoke('choose-app-icon'),
  setAppIcon: (iconPath) => ipcRenderer.invoke('set-app-icon', iconPath),
  resetAppIcon: () => ipcRenderer.invoke('reset-app-icon'),
  getAppIcon: () => ipcRenderer.invoke('get-app-icon'),
});
