"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("studioApi", {
  getBootstrap() {
    return ipcRenderer.invoke("studio:get-bootstrap");
  },
  openWorkspace(presetId) {
    return ipcRenderer.invoke("studio:open-workspace", presetId);
  },
  focusWorkspace(workspaceId) {
    return ipcRenderer.invoke("studio:focus-workspace", workspaceId);
  },
  closeWorkspace(workspaceId) {
    return ipcRenderer.invoke("studio:close-workspace", workspaceId);
  },
  setShutdownOnComplete(enabled) {
    return ipcRenderer.invoke("studio:set-shutdown-on-complete", enabled);
  },
  setShutdownDelaySec(seconds) {
    return ipcRenderer.invoke("studio:set-shutdown-delay", seconds);
  },
  cancelPendingShutdown() {
    return ipcRenderer.invoke("studio:cancel-pending-shutdown");
  },
  onWorkspacesUpdated(listener) {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on("studio:workspaces-updated", handler);
    return () => {
      ipcRenderer.removeListener("studio:workspaces-updated", handler);
    };
  },
  onQueueUpdated(listener) {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on("studio:queue-updated", handler);
    return () => {
      ipcRenderer.removeListener("studio:queue-updated", handler);
    };
  },
  onSystemActionsUpdated(listener) {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on("studio:system-actions-updated", handler);
    return () => {
      ipcRenderer.removeListener("studio:system-actions-updated", handler);
    };
  }
});
