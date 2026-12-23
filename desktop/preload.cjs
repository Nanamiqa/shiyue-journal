/* eslint-disable @typescript-eslint/no-require-imports */
const { contextBridge, ipcRenderer } = require("electron");

let flush = null;
ipcRenderer.on("shiyue:flush", async () => {
  try { ipcRenderer.send("shiyue:flushed", flush ? await flush() : false); }
  catch { ipcRenderer.send("shiyue:flushed", false); }
});
ipcRenderer.on("shiyue:resume", () => { document.body.inert = false; });

contextBridge.exposeInMainWorld("shiyueDesktop", Object.freeze({
  platform: process.platform,
  storage: Object.freeze({
    get: (key) => ipcRenderer.invoke("shiyue:storage:get", key),
    set: (key, value) => ipcRenderer.invoke("shiyue:storage:set", key, value),
    saveAll: snapshot => ipcRenderer.invoke("shiyue:storage:save-all", snapshot),
    onClose: callback => { flush = callback; },
    listTrash: () => ipcRenderer.invoke("shiyue:trash:list"),
    recover: id => ipcRenderer.invoke("shiyue:trash:recover", id),
    stats: () => ipcRenderer.invoke("shiyue:storage:stats"),
  }),
  models: Object.freeze({
    getSettings: () => ipcRenderer.invoke("shiyue:models:get"),
    saveSettings: (settings) => ipcRenderer.invoke("shiyue:models:save", settings),
    test: (capability) => ipcRenderer.invoke("shiyue:models:test", capability),
    vision: (request) => ipcRenderer.invoke("shiyue:models:vision", request),
    plan: (request) => ipcRenderer.invoke("shiyue:models:plan", request),
  }),
  system: Object.freeze({
    openDataDirectory: () => ipcRenderer.invoke("shiyue:system:open-data"),
    getStatus: () => ipcRenderer.invoke("shiyue:system:status"),
  }),
  export: Object.freeze({
    savePng: (payload) => ipcRenderer.invoke("shiyue:export:png", payload),
    savePdf: (payload) => ipcRenderer.invoke("shiyue:export:pdf", payload),
  }),
  backup: Object.freeze({
    save: (value) => ipcRenderer.invoke("shiyue:backup:save", value),
    restore: value => ipcRenderer.invoke("shiyue:backup:restore", value),
    load: () => ipcRenderer.invoke("shiyue:backup:load"),
    saveAutomatic: (value) => ipcRenderer.invoke("shiyue:backup:auto", value),
  }),
}));
