"use strict";

class SiteAdapter {
  constructor(config) {
    const safe = config && typeof config === "object" ? config : {};
    this.siteId = String(safe.siteId || "").trim();
    this.adapterKey = String(safe.adapterKey || "").trim();
    this.displayName = String(safe.displayName || this.siteId || this.adapterKey || "Unknown Site").trim();
    this.launchUrl = String(safe.launchUrl || "").trim();
    this.canvasHints = Array.isArray(safe.canvasHints) ? safe.canvasHints.slice() : [];
    this.capabilities = Array.isArray(safe.capabilities) ? safe.capabilities.slice() : [];
    this.implementationState = String(safe.implementationState || "planned").trim();
    this.notes = String(safe.notes || "").trim();
  }

  getManifest() {
    return {
      siteId: this.siteId,
      adapterKey: this.adapterKey,
      displayName: this.displayName,
      launchUrl: this.launchUrl,
      canvasHints: this.canvasHints.slice(),
      capabilities: this.capabilities.slice(),
      implementationState: this.implementationState,
      notes: this.notes
    };
  }

  canHandleUrl(url) {
    const current = String(url || "").trim().toLowerCase();
    if (!current) return false;
    if (this.launchUrl && current.startsWith(String(this.launchUrl).toLowerCase())) {
      return true;
    }
    return this.canvasHints.some((hint) => current.includes(String(hint || "").toLowerCase()));
  }

  createWorkspaceHealthTasks(workspace) {
    const pageUrl = String(workspace && workspace.pageUrl ? workspace.pageUrl : "").trim();
    const active = String(workspace && workspace.status ? workspace.status : "").trim();
    const isMatched = this.canHandleUrl(pageUrl);
    const isConnected = active === "active" || active === "connected";

    return [
      {
        id: `${workspace.id}:window`,
        name: "Workspace window",
        model: this.displayName,
        status: isConnected ? "running" : "pending",
        repeat: 1
      },
      {
        id: `${workspace.id}:adapter`,
        name: "Adapter bridge",
        model: this.adapterKey,
        status: isConnected ? "running" : "pending",
        repeat: 1
      },
      {
        id: `${workspace.id}:canvas`,
        name: "Canvas target",
        model: isMatched ? "Matched" : "Waiting",
        status: isMatched ? "running" : "pending",
        repeat: 1
      }
    ];
  }

  describeMigrationSource() {
    return "Adapter implementation pending.";
  }
}

module.exports = {
  SiteAdapter
};
