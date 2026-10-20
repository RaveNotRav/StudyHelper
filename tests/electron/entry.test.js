import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (filePath) => fs.readFileSync(path.join(root, filePath), 'utf8');
const pkg = JSON.parse(read('package.json'));

describe('Electron root entry', () => {
  it('points main at an existing file', () => {
    expect(pkg.main).toBe('electron/main.js');
    expect(fs.existsSync(path.join(root, pkg.main))).toBe(true);
  });

  it('has a usable dev launcher and preload', () => {
    expect(pkg.scripts['electron:dev']).toContain('node electron/launch.js');
    expect(fs.existsSync(path.join(root, 'electron/launch.js'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'electron/preload.js'))).toBe(true);
  });

  it('registers every preload channel in the main process', () => {
    const preload = read('electron/preload.js');
    const main = read('electron/main.js');
    const channels = [...preload.matchAll(/ipcRenderer\.(?:send|invoke)\('([^']+)'/g)].map(
      (match) => match[1],
    );

    expect(channels.length).toBe(7);
    for (const channel of channels) {
      expect(main).toContain(`'${channel}'`);
    }
  });

  it('registers IPC handlers once, outside createWindow', () => {
    const main = read('electron/main.js');

    expect(main).toContain('function registerIpcHandlers');
    expect(main.indexOf('function registerIpcHandlers')).toBeLessThan(
      main.indexOf('function createWindow'),
    );
    expect(main).toContain('registerIpcHandlers();');
  });

  it('excludes the stale nested app from packaging', () => {
    expect(pkg.build.files).toContain('!electron/MyApp/**');
  });
});
