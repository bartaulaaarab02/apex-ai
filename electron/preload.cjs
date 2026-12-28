const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("apex", {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (settings) => ipcRenderer.invoke("settings:save", settings),
  getVoiceStatus: () => ipcRenderer.invoke("voice:status:get"),
  getVoiceModel: () => ipcRenderer.invoke("voice:model:get"),
  retryVoiceSetup: () => ipcRenderer.invoke("voice:retry"),
  onVoiceStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("voice:status", listener);
    return () => ipcRenderer.removeListener("voice:status", listener);
  },
  listWindows: () => ipcRenderer.invoke("windows:list"),
  captureWindow: (sourceId) => ipcRenderer.invoke("screen:capture-window", sourceId),
  ask: (messages, image) => ipcRenderer.invoke("assistant:ask", { messages, image }),
  hideWindow: () => ipcRenderer.invoke("window:hide"),
  showWindow: () => ipcRenderer.invoke("window:show"),
  quit: () => ipcRenderer.invoke("app:quit"),
});
