"use strict";

const { ipcRenderer } = require("electron");

function parseArgValue(prefix) {
  const item = process.argv.find((entry) => entry.startsWith(prefix));
  return item ? item.slice(prefix.length) : "";
}

function decodePreset() {
  const raw = parseArgValue("--sitePreset=");
  if (!raw) return null;
  try {
    return JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
  } catch (error) {
    return null;
  }
}

const workspaceId = parseArgValue("--workspaceId=");
const sitePreset = decodePreset();

let helperElement = null;
let stateButton = null;

function buildHost() {
  return document.getElementById("studio-workspace-host");
}

function createButton(label) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  Object.assign(button.style, {
    height: "28px",
    border: "1px solid rgba(15,23,42,0.12)",
    borderRadius: "999px",
    background: "#ffffff",
    color: "#0f172a",
    fontSize: "12px",
    padding: "0 12px",
    cursor: "pointer",
    boxShadow: "0 6px 16px rgba(15,23,42,0.12)"
  });
  return button;
}

function updateBadgeAuthState(payload) {
  if (!helperElement || !stateButton) return;

  const authState = String(payload && payload.authState ? payload.authState : "idle");
  const authMessage = String(
    payload && payload.authMessage ? payload.authMessage : "这里仍然是原网站页面，窗口管理和统一状态由桌面软件负责。"
  );

  helperElement.textContent = authMessage;

  if (authState === "pending") {
    stateButton.textContent = "等待登录";
    stateButton.style.background = "#fff7ed";
    stateButton.style.color = "#c2410c";
    stateButton.style.borderColor = "rgba(251,146,60,0.35)";
    return;
  }

  if (authState === "authenticated") {
    stateButton.textContent = "已登录";
    stateButton.style.background = "#ecfdf5";
    stateButton.style.color = "#047857";
    stateButton.style.borderColor = "rgba(16,185,129,0.28)";
    return;
  }

  if (authState === "cancelled" || authState === "failed") {
    stateButton.textContent = authState === "failed" ? "登录失败" : "登录未完成";
    stateButton.style.background = "#fef2f2";
    stateButton.style.color = "#b91c1c";
    stateButton.style.borderColor = "rgba(248,113,113,0.3)";
    return;
  }

  stateButton.textContent = "桌面已接管";
  stateButton.style.background = "#eff6ff";
  stateButton.style.color = "#1d4ed8";
  stateButton.style.borderColor = "rgba(96,165,250,0.3)";
}

function injectWorkspaceBadge() {
  if (!workspaceId || !sitePreset || buildHost()) return;

  const host = document.createElement("div");
  host.id = "studio-workspace-host";
  Object.assign(host.style, {
    position: "fixed",
    top: "18px",
    left: "18px",
    zIndex: "2147483647",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    pointerEvents: "auto"
  });

  const card = document.createElement("section");
  Object.assign(card.style, {
    minWidth: "280px",
    maxWidth: "360px",
    padding: "12px",
    borderRadius: "16px",
    background: "rgba(255,255,255,0.96)",
    color: "#0f172a",
    border: "1px solid rgba(15,23,42,0.08)",
    boxShadow: "0 20px 40px rgba(15,23,42,0.18)",
    backdropFilter: "blur(12px)",
    fontFamily: "\"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
  });

  const title = document.createElement("div");
  title.textContent = `${sitePreset.name} Workspace`;
  Object.assign(title.style, {
    fontSize: "14px",
    fontWeight: "700"
  });

  const meta = document.createElement("div");
  meta.textContent = `Adapter: ${sitePreset.adapterKey}`;
  Object.assign(meta.style, {
    marginTop: "4px",
    fontSize: "11px",
    color: "#64748b"
  });

  helperElement = document.createElement("div");
  helperElement.textContent = "这里仍然是原网站页面，窗口管理和统一状态由桌面软件负责。";
  Object.assign(helperElement.style, {
    marginTop: "10px",
    fontSize: "12px",
    lineHeight: "1.5",
    color: "#334155"
  });

  const actions = document.createElement("div");
  Object.assign(actions.style, {
    display: "flex",
    gap: "8px",
    marginTop: "12px",
    flexWrap: "wrap"
  });

  const shellButton = createButton("打开控制台");
  shellButton.addEventListener("click", () => {
    ipcRenderer.send("workspace:request-shell-focus");
  });

  stateButton = createButton("桌面已接管");
  stateButton.disabled = true;

  actions.appendChild(shellButton);
  actions.appendChild(stateButton);

  card.appendChild(title);
  card.appendChild(meta);
  card.appendChild(helperElement);
  card.appendChild(actions);
  host.appendChild(card);
  document.documentElement.appendChild(host);

  updateBadgeAuthState({
    authState: "idle",
    authMessage: "这里仍然是原网站页面，窗口管理和统一状态由桌面软件负责。"
  });
}

function publishMetadata(status) {
  ipcRenderer.send("workspace:metadata", {
    workspaceId,
    status,
    title: document.title,
    pageUrl: location.href
  });
}

window.addEventListener("DOMContentLoaded", () => {
  injectWorkspaceBadge();
  publishMetadata("connected");
});

window.addEventListener("focus", () => {
  publishMetadata("active");
});

window.addEventListener("beforeunload", () => {
  publishMetadata("navigating");
});

ipcRenderer.on("workspace:auth-state", (_event, payload) => {
  updateBadgeAuthState(payload);
});

setInterval(() => {
  publishMetadata("active");
}, 5000);
