"use strict";

const { SiteAdapter } = require("../../core/adapter-contract");

class RunwayAdapter extends SiteAdapter {
  constructor(config) {
    super({
      ...config,
      implementationState: "priority",
      notes: "Primary migration target from the current Runway browser extension."
    });
  }

  describeMigrationSource() {
    return "Migrate queue detection, node focus, status polling, download collection, and multi-window handoff from the existing extension content script.";
  }
}

module.exports = {
  RunwayAdapter
};
