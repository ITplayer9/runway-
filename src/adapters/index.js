"use strict";

const { SiteAdapter } = require("../core/adapter-contract");
const { sitePresets } = require("../shared/site-presets");
const { RunwayAdapter } = require("./runway/adapter");

function createAdapterForPreset(preset) {
  if (!preset || typeof preset !== "object") {
    throw new Error("Invalid site preset.");
  }

  if (preset.id === "runway") {
    return new RunwayAdapter({
      siteId: preset.id,
      adapterKey: preset.adapterKey,
      displayName: preset.name,
      launchUrl: preset.launchUrl,
      canvasHints: preset.canvasHints,
      capabilities: preset.capabilities
    });
  }

  return new SiteAdapter({
    siteId: preset.id,
    adapterKey: preset.adapterKey,
    displayName: preset.name,
    launchUrl: preset.launchUrl,
    canvasHints: preset.canvasHints,
    capabilities: preset.capabilities,
    implementationState: "planned",
    notes: "Workspace shell ready. Site-specific selectors and actions still need mapping."
  });
}

function createAdapterRegistry() {
  const adapters = new Map();

  for (const preset of sitePresets) {
    const adapter = createAdapterForPreset(preset);
    adapters.set(adapter.adapterKey, adapter);
  }

  return {
    get(adapterKey) {
      return adapters.get(String(adapterKey || "").trim()) || null;
    },
    list() {
      return Array.from(adapters.values());
    },
    listManifests() {
      return Array.from(adapters.values()).map((adapter) => ({
        ...adapter.getManifest(),
        migrationSource: adapter.describeMigrationSource()
      }));
    }
  };
}

module.exports = {
  createAdapterRegistry
};
