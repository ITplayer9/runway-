"use strict";

const { EventEmitter } = require("node:events");

class WorkspaceStore extends EventEmitter {
  constructor() {
    super();
    this.workspaceSeq = 1;
    this.records = new Map();
  }

  nextWorkspaceId() {
    return `workspace-${this.workspaceSeq++}`;
  }

  createRecord(preset) {
    const workspaceId = this.nextWorkspaceId();
    const record = {
      id: workspaceId,
      siteId: String(preset.id || "").trim(),
      name: String(preset.name || "").trim(),
      adapterKey: String(preset.adapterKey || "").trim(),
      launchUrl: String(preset.launchUrl || "").trim(),
      status: "launching",
      openedAt: Date.now(),
      lastSeenAt: Date.now(),
      title: `${String(preset.name || "Workspace").trim()} Workspace`,
      pageUrl: String(preset.launchUrl || "").trim(),
      authState: "idle",
      authMessage: "等待登录动作",
      authWindowOpen: false,
      authUpdatedAt: Date.now(),
      browserWindow: null
    };
    this.records.set(workspaceId, record);
    this.emitChange();
    return record;
  }

  setWindow(workspaceId, browserWindow) {
    const current = this.records.get(String(workspaceId || "").trim());
    if (!current) return null;
    current.browserWindow = browserWindow || null;
    this.emitChange();
    return current;
  }

  update(workspaceId, patch) {
    const current = this.records.get(String(workspaceId || "").trim());
    if (!current) return null;
    const safePatch = patch && typeof patch === "object" ? patch : {};
    Object.assign(current, safePatch, {
      lastSeenAt: Number(safePatch.lastSeenAt || Date.now())
    });
    this.emitChange();
    return current;
  }

  setAuthState(workspaceId, patch) {
    const current = this.records.get(String(workspaceId || "").trim());
    if (!current) return null;
    const safePatch = patch && typeof patch === "object" ? patch : {};
    Object.assign(current, safePatch, {
      authUpdatedAt: Date.now(),
      lastSeenAt: Date.now()
    });
    this.emitChange();
    return current;
  }

  remove(workspaceId) {
    const current = this.records.get(String(workspaceId || "").trim());
    if (!current) return false;
    this.records.delete(current.id);
    this.emitChange();
    return true;
  }

  get(workspaceId) {
    return this.records.get(String(workspaceId || "").trim()) || null;
  }

  list() {
    return Array.from(this.records.values()).sort((a, b) => b.openedAt - a.openedAt);
  }

  serialize(record) {
    if (!record) return null;
    return {
      id: record.id,
      siteId: record.siteId,
      name: record.name,
      adapterKey: record.adapterKey,
      launchUrl: record.launchUrl,
      status: record.status,
      openedAt: record.openedAt,
      lastSeenAt: record.lastSeenAt,
      title: record.title,
      pageUrl: record.pageUrl,
      authState: record.authState,
      authMessage: record.authMessage,
      authWindowOpen: Boolean(record.authWindowOpen),
      authUpdatedAt: record.authUpdatedAt
    };
  }

  snapshot() {
    return this.list()
      .map((record) => this.serialize(record))
      .filter(Boolean);
  }

  emitChange() {
    this.emit("changed", this.snapshot());
  }
}

module.exports = {
  WorkspaceStore
};
