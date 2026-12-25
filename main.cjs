'use strict';
const fs = require('fs');
const path = require('path');
const electron = require('electron');
const { Store } = require('./store.cjs');
const { capture } = require('./capture.cjs');
const { captureClaudeCode } = require('./cli-spawn.cjs');
const { copyText, formats } = require('./copy.cjs');
const { LogFile } = require('./log-file.cjs');

const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, shell } = electron;
const CHANNEL = 'network-inspector';
const UPDATE_DELAY = 150;
const SOURCES = ['net', 'node', 'page', 'cli'];
const BODY_LIMITS = { '4m': 4 * 1024 * 1024, '512k': 512 * 1024, '16m': 16 * 1024 * 1024 };
// The allowed values of each setting, the default one first.
const SETTINGS = {
  net: [true, false], node: [true, false], page: [true, false], cli: [false, true], openAtStart: [false, true],
  hide: [true, false], maxBody: Object.keys(BODY_LIMITS), log: ['off', 'summary', 'full'], logDays: ['7', '1', '30', '90'],
};

module.exports = function (ctx) {
  let settings;
  const store = new Store((source) => settings[source]);
  const logFile = new LogFile(path.join(ctx.dir, 'logs'), store, ctx.log);
  store.onFinish = (entry) => logFile.add(entry);

  function applySettings(stored) {
    settings = Object.fromEntries(Object.entries(SETTINGS).map(([name, values]) =>
      [name, values.includes(stored[name]) ? stored[name] : values[0]]));
    store.hide = settings.hide;
    store.maxBody = BODY_LIMITS[settings.maxBody];
    logFile.configure({ mode: settings.log, days: Number(settings.logDays) });
  }
  applySettings(ctx.getSettings());
  // Plugins load before Claude itself, so this also sees its first requests.
  const { updatePages, unrecorded } = capture(electron, store, ctx.log);
  const claudeCode = captureClaudeCode(electron, { store, unrecorded, log: ctx.log });
  claudeCode.update();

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

  function change(name, value) {
    if (!Object.hasOwn(SETTINGS, name) || !SETTINGS[name].includes(value)) throw new Error(`invalid setting: ${name}`);
    const { hide } = settings;
    applySettings(ctx.setSettings({ [name]: value }));
    if (SOURCES.includes(name)) {
      updatePages();
      claudeCode.update();
    }
    if (settings.hide !== hide) win?.webContents.send(CHANNEL, null); // to load everything again
  }

  /** Copy a request in one of the formats; returns the code of the problem, if any. */
  function copy(id, format) {
    const entry = store.entries.get(id);
    if (!entry) return 'gone';
    try {
      clipboard.writeText(copyText(store, entry, format));
      return '';
    } catch (e) {
      if (!e.code) throw e;
      return e.code;
    }
  }

  /** Let the user choose a format in a menu at the pointer; null when they do not. */
  const copyMenu = ({ id, labels }) => new Promise((resolve) => {
    const items = formats.map((format) => ({
      label: String(labels[format]), click: () => resolve({ format, problem: copy(id, format) }),
    }));
    items.splice(3, 0, { type: 'separator' });
    // The click comes after the menu has closed.
    Menu.buildFromTemplate(items).popup({ window: win, callback: () => setTimeout(resolve, 200, null) });
  });

  const actions = {
    init() {
      store.changed.clear();
      return {
        lang: language(), paused: store.paused, hide: store.hide,
        entries: [...store.entries.values()].map((entry) => store.summary(entry)),
      };
    },
    detail(id) {
      const entry = store.entries.get(id);
      return entry ? store.describe(entry) : null;
    },
    pause(paused) { store.paused = Boolean(paused); },
    clear() { store.clear(); },
    hide(hide) { change('hide', hide); },
    copy: ({ id, format }) => copy(id, format),
    copyMenu,
    exportHar,
  };
  ipcMain.handle(CHANNEL, (event, action, value) => {
    // Only for our own window: this is everything Claude sends and receives.
    if (!win || event.sender !== win.webContents || !Object.hasOwn(actions, action)) throw new Error('not allowed');
    return actions[action](value);
  });

  ctx.rpc.handle('open', () => { open(); });
  ctx.rpc.handle('set', change);
  ctx.rpc.handle('settings', () => settings);
  ctx.rpc.handle('openLogs', async () => {
    fs.mkdirSync(logFile.dir, { recursive: true, mode: 0o700 });
    const error = await shell.openPath(logFile.dir);
    if (error) throw new Error(error);
  });
  app.on('will-quit', () => {
    logFile.close(store.entries.values());
    claudeCode.close();
  });
  ctx.onReady(() => { if (settings.openAtStart) open(); });
};
