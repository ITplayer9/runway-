"use strict";

const { EventEmitter } = require("node:events");

function cloneValue(value) {
  return JSON.parse(JSON.stringify(value));
}

function createSeedGroups() {
  return [
    {
      id: "group-runway-seed",
      name: "Runway Product Launch",
      siteId: "runway",
      running: 1,
      tasks: [
        { id: "task-001", name: "Hero shot transition", model: "Gen-4", status: "running", repeat: 3 },
        { id: "task-002", name: "Close-up upscale", model: "Topaz AI", status: "pending", repeat: 1 }
      ]
    },
    {
      id: "group-migration",
      name: "Migration Checklist",
      siteId: "shared",
      running: 0,
      tasks: [
        { id: "task-003", name: "Extract queue runtime", model: "Core", status: "running", repeat: 1 },
        { id: "task-004", name: "Attach Runway adapter", model: "Adapter", status: "pending", repeat: 1 }
      ]
    }
  ];
}

class QueueRuntime extends EventEmitter {
  constructor(adapterRegistry) {
    super();
    this.adapterRegistry = adapterRegistry;
    this.groups = new Map();
    this.workspaceGroupIds = new Map();

    for (const group of createSeedGroups()) {
      this.groups.set(group.id, cloneValue(group));
    }
  }

  getWorkspaceGroupId(workspaceId) {
    return this.workspaceGroupIds.get(String(workspaceId || "").trim()) || "";
  }

  ensureWorkspaceGroup(workspace) {
    if (!workspace || !workspace.id) return null;
    const existingId = this.getWorkspaceGroupId(workspace.id);
    const adapter = this.adapterRegistry.get(workspace.adapterKey);
    if (!adapter) return null;

    const tasks = adapter.createWorkspaceHealthTasks(workspace);
    const running = tasks.filter((task) => task.status === "running").length;
    const groupId = existingId || `workspace-group:${workspace.id}`;
    const group = {
      id: groupId,
      name: `${workspace.name} Session`,
      siteId: workspace.siteId,
      running,
      tasks
    };

    this.workspaceGroupIds.set(workspace.id, groupId);
    this.groups.set(groupId, group);
    this.emitChange();
    return group;
  }

  removeWorkspaceGroup(workspaceId) {
    const groupId = this.getWorkspaceGroupId(workspaceId);
    if (!groupId) return false;
    this.workspaceGroupIds.delete(String(workspaceId || "").trim());
    const removed = this.groups.delete(groupId);
    if (removed) this.emitChange();
    return removed;
  }

  list() {
    return Array.from(this.groups.values()).sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  }

  snapshot() {
    return this.list().map((group) => cloneValue(group));
  }

  emitChange() {
    this.emit("changed", this.snapshot());
  }
}

module.exports = {
  QueueRuntime
};
