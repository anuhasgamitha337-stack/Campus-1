const { contextBridge, ipcRenderer } = require('electron');
const on = (ch) => (cb) => ipcRenderer.on(ch, (_e, d) => cb(d));
contextBridge.exposeInMainWorld('api', {
  loadData: () => ipcRenderer.invoke('data:load'),
  saveData: (d) => ipcRenderer.invoke('data:save', d),
  pickFiles: () => ipcRenderer.invoke('file:pick'),
  openFile: (p) => ipcRenderer.invoke('file:open', p),
  deleteFile: (p) => ipcRenderer.invoke('file:delete', p),
  licenseState: () => ipcRenderer.invoke('license:state'),
  activate: (k) => ipcRenderer.invoke('license:activate', k),
  connectEmail: (url) => ipcRenderer.invoke('email:connect', url),
  startEmailSync: (url) => ipcRenderer.invoke('email:start', url),
  syncEmailNow: () => ipcRenderer.invoke('email:sync'),
  onEmails: on('email:alerts'),
  onEmailStatus: on('email:status')
});

// Real-inbox bridge. The renderer only ever sees sealed (encrypted) strings, never a stored password.
contextBridge.exposeInMainWorld('unihubMail', {
  imapConnect: (cfg) => ipcRenderer.invoke('mail:imapConnect', cfg),
  graphStart: (cfg) => ipcRenderer.invoke('mail:graphStart', cfg),
  graphFinish: (h) => ipcRenderer.invoke('mail:graphFinish', h),
  graphCancel: (h) => ipcRenderer.invoke('mail:graphCancel', h),
  fetch: (sealed) => ipcRenderer.invoke('mail:fetch', sealed),
  forget: () => ipcRenderer.invoke('mail:forget'),
  openUrl: (u) => ipcRenderer.invoke('mail:openUrl', u)
});