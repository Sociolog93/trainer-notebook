const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('native', {
  load: () => ipcRenderer.invoke('db:load'),
  set: (id, doc) => ipcRenderer.invoke('db:set', id, doc),
  del: (id) => ipcRenderer.invoke('db:del', id),
  media: (bytes, type) => ipcRenderer.invoke('media:put', bytes, type),
  save: (name, data) => ipcRenderer.invoke('file:save', name, data),
  notify: (body) => ipcRenderer.invoke('notify', body),
  http: (url) => ipcRenderer.invoke('http:get', url),
  version: () => ipcRenderer.invoke('app:version'),
  checkUpdate: () => ipcRenderer.invoke('upd:check'),
  installUpdate: () => ipcRenderer.invoke('upd:install'),
  onUpdate: (cb) => ipcRenderer.on('upd', (_e, s) => cb(s))
});
