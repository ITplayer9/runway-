"use strict";

const sitePresets = [
  {
    id: "runway",
    name: "Runway",
    category: "Video Workflow",
    launchUrl: "https://app.runwayml.com/",
    description: "Current priority integration. Best fit for migrating the existing queue extension.",
    adapterKey: "runwayAdapter",
    canvasHints: ["/ai-tools/workflows", "/edit"],
    capabilities: ["queue-detection", "node-focus", "asset-download", "multi-window-handoff"],
    status: "active"
  },
  {
    id: "comfyui",
    name: "ComfyUI",
    category: "Node Canvas",
    launchUrl: "http://127.0.0.1:8188/",
    description: "Local node-canvas workflow. Useful for testing the host shell against a controllable canvas app.",
    adapterKey: "comfyUiAdapter",
    canvasHints: ["/"],
    capabilities: ["node-discovery", "queue-sync"],
    status: "candidate"
  },
  {
    id: "luma",
    name: "Luma",
    category: "Video Generation",
    launchUrl: "https://dream-machine.lumalabs.ai/",
    description: "Candidate cloud workspace window. Adapter still needs selector mapping.",
    adapterKey: "lumaAdapter",
    canvasHints: ["/"],
    capabilities: ["workspace-launch"],
    status: "candidate"
  }
];

module.exports = {
  sitePresets
};
