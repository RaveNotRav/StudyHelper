const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

let mainWindow;

const distIconPath = path.join(__dirname, '../dist/icon.ico');
const publicIconPath = path.join(__dirname, '../public/icon.ico');
const defaultIconPath = fs.existsSync(distIconPath) ? distIconPath : publicIconPath;
const appIconSettingsPath = path.join(app.getPath('userData'), 'studyhelper-app-icon.json');

function loadSavedAppIcon() {
  try {
    if (!fs.existsSync(appIconSettingsPath)) {
      return defaultIconPath;
    }
    const raw = fs.readFileSync(appIconSettingsPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.iconPath && fs.existsSync(parsed.iconPath)) {
      return parsed.iconPath;
    }
  } catch (error) {
    console.warn('Failed to load saved app icon:', error);
  }
  return defaultIconPath;
}

function saveAppIcon(iconPath) {
  const safePath = iconPath || defaultIconPath;
  fs.writeFileSync(appIconSettingsPath, JSON.stringify({ iconPath: safePath }, null, 2));
}

function registerIpcHandlers() {
  ipcMain.on('window:minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });

  ipcMain.on('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });

  ipcMain.on('window:close', () => {
    if (mainWindow) mainWindow.close();
  });

  ipcMain.handle('choose-app-icon', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a custom app icon',
      filters: [
        { name: 'Icons', extensions: ['ico', 'png', 'jpg', 'jpeg'] },
        { name: 'All Files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });

    if (!result.canceled && result.filePaths && result.filePaths[0]) {
      return result.filePaths[0];
    }

    return null;
  });

  ipcMain.handle('set-app-icon', async (_, iconPath) => {
    if (!iconPath || !fs.existsSync(iconPath)) {
      return null;
    }

    saveAppIcon(iconPath);
    if (mainWindow) {
      mainWindow.setIcon(iconPath);
    }
    return iconPath;
  });

  ipcMain.handle('reset-app-icon', async () => {
    saveAppIcon(defaultIconPath);
    if (mainWindow) {
      mainWindow.setIcon(defaultIconPath);
    }
    return defaultIconPath;
  });

  ipcMain.handle('get-app-icon', async () => {
    return loadSavedAppIcon();
  });
}

function createWindow() {
  const savedIcon = loadSavedAppIcon();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 830,
    minWidth: 900,
    minHeight: 650,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#e6ecf5',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false, // Allow local blob/file streams
    },
    icon: savedIcon,
  });

  mainWindow.webContents.session.clearCache();

  const isDev = process.env.NODE_ENV === 'development' || process.env.WAIT_ON_WEB === 'true';

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
