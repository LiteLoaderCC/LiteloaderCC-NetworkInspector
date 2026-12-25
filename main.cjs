'use strict';
const fs = require('fs');
const path = require('path');
const electron = require('electron');
const { Store } = require('./store.cjs');
const { capture } = require('./capture.cjs');

const { app, BrowserWindow, dialog, ipcMain, nativeTheme } = electron;
const CHANNEL = 'network-inspector';
const UPDATE_DELAY = 150;
const SOURCES = ['net', 'node', 'page'];

module.exports = function (ctx) {
  let settings = ctx.getSettings();
  const store = new Store((source) => settings[source] !== false);
  // Plugins load before Claude itself, so this also sees its first requests.
  const { updatePages } = capture(electron, store, ctx.log);

  let win = null;
  let timer = null;
  store.onChange = () => {
    if (!win) {
      store.changed.clear(); // the window starts with the whole list
      return;
    }
    timer ||= setTimeout(() => {
      timer = null;
      win?.webContents.send(CHANNEL, store.takeChanges());
    }, UPDATE_DELAY);
  };

  function language() {
    const [first = ''] = app.getPreferredSystemLanguages();
    if (!/^zh\b/i.test(first)) return 'en';
    return /hant|-(tw|hk|mo)\b/i.test(first) ? 'zh-TW' : 'zh-CN';
  }

  function open() {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      return;
    }
    win = new BrowserWindow({
      width: 1100, height: 720, minWidth: 640, minHeight: 360, title: 'Network inspector',
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#1f1f1f' : '#ffffff',
      webPreferences: {
        preload: path.join(__dirname, 'view', 'preload.cjs'),
        partition: 'network-inspector', // in memory, apart from Claude's session
        sandbox: true, contextIsolation: true, nodeIntegration: false,
      },
    });
    win.setMenuBarVisibility(false);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.on('closed', () => { win = null; });
    win.loadFile(path.join(__dirname, 'view', 'index.html')).catch((e) => ctx.log('window failed', e));
  }

  async function exportHar() {
    const name = `claude-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.har`;
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      defaultPath: path.join(app.getPath('downloads'), name),
      filters: [{ name: 'HTTP Archive', extensions: ['har'] }],
    });
    if (canceled || !filePath) return false;
    const har = store.toHar({ name: 'LiteLoaderCC network-inspector', version: ctx.manifest.version });
    await fs.promises.writeFile(filePath, JSON.stringify(har, null, 1), { mode: 0o600 });
    return true;
  }

  const actions = {
    init() {
      store.changed.clear();
      return {
        lang: language(), paused: store.paused,
        entries: [...store.entries.values()].map((entry) => store.summary(entry)),
      };
    },
    detail(id) {
      const entry = store.entries.get(id);
      return entry ? store.describe(entry) : null;
    },
    pause(paused) { store.paused = Boolean(paused); },
    clear() { store.clear(); },
    exportHar,
  };
  ipcMain.handle(CHANNEL, (event, action, value) => {
    // Only for our own window: this is everything Claude sends and receives.
    if (!win || event.sender !== win.webContents || !Object.hasOwn(actions, action)) throw new Error('not allowed');
    return actions[action](value);
  });

  ctx.rpc.handle('open', () => { open(); });
  ctx.rpc.handle('set', (name, value) => {
    if (![...SOURCES, 'openAtStart'].includes(name)) throw new Error(`unknown setting: ${name}`);
    settings = ctx.setSettings({ [name]: Boolean(value) });
    updatePages();
  });
  ctx.onReady(() => { if (settings.openAtStart) open(); });
};
