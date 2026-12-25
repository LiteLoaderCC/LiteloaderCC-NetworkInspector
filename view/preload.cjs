'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const CHANNEL = 'network-inspector';

contextBridge.exposeInMainWorld('inspector', {
  call: (action, value) => ipcRenderer.invoke(CHANNEL, action, value),
  onChanges: (listener) => { ipcRenderer.on(CHANNEL, (_event, entries) => listener(entries)); },
});
