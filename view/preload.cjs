'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const CHANNEL = 'network-inspector';

contextBridge.exposeInMainWorld('inspector', {
  call: (action, value) => ipcRenderer.invoke(CHANNEL, action, value),
  // Called with changed entries, or null when all have to be loaded again.
  onChanges: (listener) => { ipcRenderer.on(CHANNEL, (_event, entries) => listener(entries)); },
});
