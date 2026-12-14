// Quick-capture window ("add a task" from anywhere): it only needs these three, so it only gets these three.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  captureClose: (added) => ipcRenderer.invoke('capture:close', added),
  checklistAdd: (t, opts) => ipcRenderer.invoke('checklist:add', t, opts),
  checklistParse: (t) => ipcRenderer.invoke('checklist:parse', t),
});
