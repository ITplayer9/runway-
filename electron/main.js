"use strict";

const path = require("node:path");
const { app, BrowserWindow, ipcMain, shell, Menu } = require("electron");
const { sitePresets } = require("../src/shared/site-presets");
const { createAdapterRegistry } = require("../src/adapters");
const { WorkspaceStore } = require("../src/core/workspace-store");
const { QueueRuntime } = require("../src/core/queue-runtime");
const { SystemActionRuntime } = require("../src/core/system-action-runtime");

let shellWindow = null;

const adapterRegistry = createAdapterRegistry();
const workspaceStore = new WorkspaceStore();
const queueRuntime = new QueueRuntime(adapterRegistry);
const systemActionRuntime = new SystemActionRuntime();

const authVerificationTokenByWorkspaceId = new Map();
const forcedRunwayRedirectByWorkspaceId = new Map();

const SHARED_WORKSPACE_PARTITION = "persist:runway-studio-workspaces";
const RUNWAY_APP_HOME_URL = "https://app.runwayml.com/";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createShellWindow() {
  shellWindow = new BrowserWindow({
    width: 1580,
    height: 980,
    minWidth: 1180,
    minHeight: 760,
    title: "Runway Studio Desktop",
    backgroundColor: "#f5f7fb",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  shellWindow.loadFile(path.join(__dirname, "..", "src", "shell", "index.html"));
  shellWindow.on("closed", () => {
    shellWindow = null;
  });
}

function parseUrl(rawUrl) {
  try {
    return new URL(String(rawUrl || ""));
  } catch (error) {
    return null;
  }
}

function isRunwayUrl(rawUrl) {
  const url = parseUrl(rawUrl);
  return Boolean(url && /(^|\.)runwayml\.com$/i.test(url.hostname));
}

function isRunwayAppUrl(rawUrl) {
  const url = parseUrl(rawUrl);
  return Boolean(url && /^app\.runwayml\.com$/i.test(url.hostname));
}

function isGoogleAuthUrl(rawUrl) {
  const url = parseUrl(rawUrl);
  return Boolean(
    url &&
      (/^accounts\.google\.com$/i.test(url.hostname) ||
        /(^|\.)google\.com$/i.test(url.hostname) ||
        /(^|\.)googleusercontent\.com$/i.test(url.hostname))
  );
}

function isAuthFlowUrl(rawUrl) {
  const url = parseUrl(rawUrl);
  if (!url) return false;

  const current = `${url.hostname}${url.pathname}${url.search}`.toLowerCase();
  return (
    isRunwayUrl(rawUrl) ||
    isGoogleAuthUrl(rawUrl) ||
    current.includes("oauth") ||
    current.includes("signin") ||
    current.includes("sign-in") ||
    current.includes("login") ||
    current.includes("accounts")
  );
}

function isLikelyRunwayLoginUrl(rawUrl) {
  const url = parseUrl(rawUrl);
  if (!url) return false;

  const current = `${url.hostname}${url.pathname}${url.search}`.toLowerCase();
  return (
    isRunwayUrl(rawUrl) ||
    isGoogleAuthUrl(rawUrl) ||
    current.includes("oauth") ||
    current.includes("signin") ||
    current.includes("sign-in") ||
    current.includes("login") ||
    current.includes("accounts")
  );
}

function isStableRunwayWorkspaceUrl(rawUrl) {
  const url = parseUrl(rawUrl);
  if (!url || !isRunwayUrl(rawUrl)) return false;

  const pathname = String(url.pathname || "/").toLowerCase();
  const current = `${url.hostname}${url.pathname}${url.search}`.toLowerCase();

  if (pathname === "/" || pathname === "") return false;
  if (current.includes("login") || current.includes("signin") || current.includes("oauth") || current.includes("auth")) {
    return false;
  }

  return pathname.includes("/ai-tools/") || pathname.includes("/video-tools/") || pathname.includes("/teams/");
}

function isRunwayIntermediateUrl(rawUrl) {
  const url = parseUrl(rawUrl);
  if (!url) return false;

  const current = `${url.hostname}${url.pathname}${url.search}`.toLowerCase();
  return (
    /^auth\.runwayml\.com$/i.test(url.hostname) ||
    current.includes("/callback") ||
    current.includes("callback") ||
    current.includes("oauth") ||
    current.includes("auth") ||
    current.includes("google") ||
    !isRunwayAppUrl(rawUrl)
  );
}

function shouldProbeWorkspaceLoginState(record) {
  if (!record) return false;
  return record.siteId === "runway" || isRunwayUrl(record.pageUrl) || isRunwayUrl(record.launchUrl);
}

function isRunwayWorkspaceRecord(record) {
  return Boolean(record && record.siteId === "runway");
}

function notifyShellWorkspacesChanged() {
  if (!shellWindow || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send("studio:workspaces-updated", workspaceStore.snapshot());
}

function notifyShellQueueChanged() {
  if (!shellWindow || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send("studio:queue-updated", queueRuntime.snapshot());
}

function notifyShellSystemActionsChanged() {
  if (!shellWindow || shellWindow.isDestroyed()) return;
  shellWindow.webContents.send("studio:system-actions-updated", systemActionRuntime.snapshot());
}

function buildWorkspaceArgs(workspaceId, preset) {
  const encoded = Buffer.from(
    JSON.stringify({
      id: preset.id,
      name: preset.name,
      adapterKey: preset.adapterKey,
      launchUrl: preset.launchUrl,
      capabilities: preset.capabilities
    })
  ).toString("base64");

  return [`--workspaceId=${workspaceId}`, `--sitePreset=${encoded}`];
}

function buildWorkspaceWebPreferences(workspaceId, preset) {
  return {
    preload: path.join(__dirname, "workspace-preload.js"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false,
    partition: SHARED_WORKSPACE_PARTITION,
    additionalArguments: buildWorkspaceArgs(workspaceId, preset)
  };
}

function syncWorkspaceIntoQueue(workspaceId) {
  const current = workspaceStore.get(workspaceId);
  if (!current) return;
  queueRuntime.ensureWorkspaceGroup(current);
}

function sendAuthStateToWorkspace(workspaceId) {
  const current = workspaceStore.get(workspaceId);
  if (!current || !current.browserWindow || current.browserWindow.isDestroyed()) return;

  current.browserWindow.webContents.send("workspace:auth-state", {
    workspaceId: current.id,
    authState: current.authState,
    authMessage: current.authMessage,
    authWindowOpen: Boolean(current.authWindowOpen)
  });
}

function updateWorkspaceAuthState(workspaceId, patch) {
  const current = workspaceStore.setAuthState(workspaceId, patch);
  if (!current) return null;

  syncWorkspaceIntoQueue(workspaceId);
  sendAuthStateToWorkspace(workspaceId);
  return current;
}

function focusWorkspace(workspaceId) {
  const record = workspaceStore.get(workspaceId);
  if (!record || !record.browserWindow || record.browserWindow.isDestroyed()) {
    return false;
  }

  record.browserWindow.show();
  record.browserWindow.focus();
  return true;
}

function cleanupWorkspaceState(workspaceId) {
  authVerificationTokenByWorkspaceId.delete(workspaceId);
  forcedRunwayRedirectByWorkspaceId.delete(workspaceId);
}

function getNextAuthVerificationToken(workspaceId) {
  const nextToken = (authVerificationTokenByWorkspaceId.get(workspaceId) || 0) + 1;
  authVerificationTokenByWorkspaceId.set(workspaceId, nextToken);
  return nextToken;
}

function isLatestAuthVerificationToken(workspaceId, token) {
  return authVerificationTokenByWorkspaceId.get(workspaceId) === token;
}

function summarizeLoginEvidence(result) {
  if (!result) return "未拿到页面状态。";
  if (result.hasLoginButton || result.hasSignupButton) {
    return "页面右上角仍显示 Login / Sign up。";
  }
  if (result.hasUserSignals) {
    return "页面已出现用户态元素。";
  }
  if (isStableRunwayWorkspaceUrl(result.url)) {
    return "页面已进入 Runway 工作区。";
  }
  if (result.reason) {
    return `登录态探针未得到明确信号：${result.reason}`;
  }
  return "页面未检测到明确的已登录信号。";
}

async function detectRunwayLoginState(workspaceWindow) {
  if (!workspaceWindow || workspaceWindow.isDestroyed()) {
    return {
      loggedIn: false,
      reason: "window_unavailable"
    };
  }

  try {
    const result = await workspaceWindow.webContents.executeJavaScript(
      `
        (() => {
          const normalize = (value) => String(value || "").replace(/\\s+/g, " ").trim().toLowerCase();
          const matchesAny = (value, patterns) => patterns.some((pattern) => pattern.test(value));
          const isVisible = (element) => {
            if (!element) return false;
            const style = window.getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            return (
              style &&
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              Number(style.opacity || 1) !== 0 &&
              rect.width > 0 &&
              rect.height > 0
            );
          };

          const interactiveElements = Array.from(
            document.querySelectorAll("a, button, [role='button'], [aria-label], [data-testid], header *, nav *")
          );

          const loginPatterns = [/^login$/, /^log in$/];
          const signupPatterns = [/^sign up$/, /^signup$/];
          const positiveSelectors = [
            "[data-testid*='avatar']",
            "[data-testid*='profile']",
            "[data-testid*='user-menu']",
            "[aria-label*='account' i]",
            "[aria-label*='profile' i]",
            "[aria-label*='workspace' i]",
            "[href*='/account']",
            "[href*='/settings']",
            "[href*='/logout']",
            "[href*='/teams/']"
          ];

          let hasLoginButton = false;
          let hasSignupButton = false;
          const visibleLabels = [];

          for (const element of interactiveElements) {
            if (!isVisible(element)) continue;
            const label = normalize(element.innerText || element.textContent || element.getAttribute("aria-label"));
            if (!label) continue;
            if (visibleLabels.length < 12) visibleLabels.push(label);
            if (matchesAny(label, loginPatterns)) hasLoginButton = true;
            if (matchesAny(label, signupPatterns)) hasSignupButton = true;
          }

          const bodyText = normalize(document.body ? document.body.innerText : "");
          const hasUserSignals = positiveSelectors.some((selector) => document.querySelector(selector)) ||
            bodyText.includes("my projects") ||
            bodyText.includes("workspace") ||
            bodyText.includes("assets") ||
            bodyText.includes("workflows") ||
            bodyText.includes("project");

          const onRunwayApp = /(^|\\.)runwayml\\.com$/i.test(location.hostname);
          const loggedIn = onRunwayApp && !hasLoginButton && !hasSignupButton && (hasUserSignals || location.hostname === "app.runwayml.com");

          return {
            loggedIn,
            url: location.href,
            title: document.title,
            readyState: document.readyState,
            hasLoginButton,
            hasSignupButton,
            hasUserSignals,
            visibleLabels,
            bodySnippet: bodyText.slice(0, 600)
          };
        })();
      `,
      true
    );

    return result && typeof result === "object"
      ? result
      : {
          loggedIn: false,
          reason: "invalid_probe_result"
        };
  } catch (error) {
    return {
      loggedIn: false,
      reason: error && error.message ? error.message : String(error)
    };
  }
}

function maybeForceAuthenticatedRunwayRedirect(workspaceId, source) {
  const current = workspaceStore.get(workspaceId);
  if (!current || !isRunwayWorkspaceRecord(current)) return false;
  if (current.authState !== "authenticated") return false;
  if (!current.browserWindow || current.browserWindow.isDestroyed()) return false;

  const currentUrl = String(current.browserWindow.webContents.getURL() || current.pageUrl || "").trim();
  if (!currentUrl || !isRunwayIntermediateUrl(currentUrl)) {
    return false;
  }

  const previous = forcedRunwayRedirectByWorkspaceId.get(workspaceId);
  if (previous && previous.url === currentUrl && Date.now() - previous.at < 4000) {
    return false;
  }

  forcedRunwayRedirectByWorkspaceId.set(workspaceId, {
    url: currentUrl,
    at: Date.now()
  });

  console.log(`[Auth Fix] ${source}: authenticated but stuck on ${currentUrl}`);
  console.log(`[Auth Fix] redirecting workspace ${workspaceId} to ${RUNWAY_APP_HOME_URL}`);

  updateWorkspaceAuthState(workspaceId, {
    authState: "authenticated",
    authMessage: "已检测到登录状态，正在进入 Runway 工作台。",
    authWindowOpen: false
  });

  current.browserWindow.loadURL(RUNWAY_APP_HOME_URL);
  current.browserWindow.show();
  current.browserWindow.focus();
  return true;
}

async function verifyWorkspaceLoginState(workspaceId, options = {}) {
  const token = getNextAuthVerificationToken(workspaceId);
  const {
    startMessage = "正在检查当前窗口登录状态",
    retryMessage = "仍需完成登录，请稍候",
    failureState = "cancelled",
    failureMessagePrefix = "登录未完成，请重试。",
    attempts = 4,
    delayMs = 1200
  } = options;

  updateWorkspaceAuthState(workspaceId, {
    authState: "pending",
    authMessage: startMessage,
    authWindowOpen: false
  });

  focusWorkspace(workspaceId);

  let lastResult = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (!isLatestAuthVerificationToken(workspaceId, token)) {
      return false;
    }

    if (attempt > 1) {
      updateWorkspaceAuthState(workspaceId, {
        authState: "pending",
        authMessage: retryMessage,
        authWindowOpen: false
      });
      await delay(delayMs);
    } else {
      await delay(700);
    }

    const current = workspaceStore.get(workspaceId);
    if (!current || !current.browserWindow || current.browserWindow.isDestroyed()) {
      return false;
    }

    lastResult = await detectRunwayLoginState(current.browserWindow);

    workspaceStore.update(workspaceId, {
      title: String(lastResult && lastResult.title ? lastResult.title : current.title),
      pageUrl: String(lastResult && lastResult.url ? lastResult.url : current.pageUrl),
      lastSeenAt: Date.now()
    });
    syncWorkspaceIntoQueue(workspaceId);

    if (lastResult && lastResult.loggedIn) {
      updateWorkspaceAuthState(workspaceId, {
        authState: "authenticated",
        authMessage: "已检测到登录状态。",
        authWindowOpen: false
      });
      maybeForceAuthenticatedRunwayRedirect(workspaceId, "login-probe");
      return true;
    }
  }

  if (!isLatestAuthVerificationToken(workspaceId, token)) {
    return false;
  }

  if (failureState === "idle") {
    updateWorkspaceAuthState(workspaceId, {
      authState: "idle",
      authMessage: "等待登录动作",
      authWindowOpen: false
    });
  } else {
    updateWorkspaceAuthState(workspaceId, {
      authState: failureState,
      authMessage: `${failureMessagePrefix}${summarizeLoginEvidence(lastResult)}`,
      authWindowOpen: false
    });
  }

  focusWorkspace(workspaceId);
  return false;
}

function schedulePassiveLoginProbe(workspaceId, reason) {
  const current = workspaceStore.get(workspaceId);
  if (!current || !shouldProbeWorkspaceLoginState(current)) return;
  if (current.authState === "pending") return;

  void verifyWorkspaceLoginState(workspaceId, {
    startMessage: reason || "正在确认当前窗口登录状态",
    retryMessage: "正在再次确认当前窗口登录状态",
    failureState: "idle",
    attempts: 1,
    delayMs: 400
  });
}

function beginRunwayInlineAuth(workspaceId, targetUrl) {
  const current = workspaceStore.get(workspaceId);
  if (!current || !current.browserWindow || current.browserWindow.isDestroyed()) {
    return { action: "deny" };
  }

  const nextUrl = String(targetUrl || "").trim();
  if (!nextUrl) {
    return { action: "deny" };
  }

  updateWorkspaceAuthState(workspaceId, {
    authState: "pending",
    authMessage: "正在当前窗口打开登录流程",
    authWindowOpen: false
  });

  current.browserWindow.loadURL(nextUrl);
  current.browserWindow.show();
  current.browserWindow.focus();
  return { action: "deny" };
}

function handleWorkspaceWindowOpen(workspaceId, url) {
  const current = workspaceStore.get(workspaceId);
  if (!current) {
    return { action: "deny" };
  }

  if (isRunwayWorkspaceRecord(current) && isLikelyRunwayLoginUrl(url)) {
    return beginRunwayInlineAuth(workspaceId, url);
  }

  shell.openExternal(url);
  return { action: "deny" };
}

function createWorkspaceWindow(presetId) {
  const preset = sitePresets.find((item) => item.id === presetId);
  if (!preset) {
    throw new Error(`Unknown preset: ${presetId}`);
  }

  const record = workspaceStore.createRecord(preset);
  const workspaceId = record.id;
  const win = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1100,
    minHeight: 720,
    title: `${preset.name} Workspace`,
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    webPreferences: buildWorkspaceWebPreferences(workspaceId, preset)
  });

  workspaceStore.setWindow(workspaceId, win);
  syncWorkspaceIntoQueue(workspaceId);

  win.on("focus", () => {
    const current = workspaceStore.get(workspaceId);
    if (!current) return;

    workspaceStore.update(workspaceId, {
      lastSeenAt: Date.now(),
      status: current.status === "closed" ? "launching" : current.status
    });
    syncWorkspaceIntoQueue(workspaceId);
  });

  win.on("closed", () => {
    cleanupWorkspaceState(workspaceId);
    queueRuntime.removeWorkspaceGroup(workspaceId);
    workspaceStore.remove(workspaceId);
  });

  win.webContents.on("did-finish-load", () => {
    sendAuthStateToWorkspace(workspaceId);
    if (maybeForceAuthenticatedRunwayRedirect(workspaceId, "did-finish-load")) {
      return;
    }

    const current = workspaceStore.get(workspaceId);
    if (shouldProbeWorkspaceLoginState(current) && current.authState !== "authenticated") {
      schedulePassiveLoginProbe(workspaceId, "正在确认当前窗口登录状态");
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    return handleWorkspaceWindowOpen(workspaceId, url);
  });

  win.webContents.on("did-create-window", (childWindow, details) => {
    childWindow.close();
    if (details && details.url) {
      handleWorkspaceWindowOpen(workspaceId, details.url);
    }
  });

  win.webContents.on("page-title-updated", (_event, title) => {
    const current = workspaceStore.get(workspaceId);
    if (!current) return;

    workspaceStore.update(workspaceId, {
      title: title || current.title,
      lastSeenAt: Date.now()
    });
    syncWorkspaceIntoQueue(workspaceId);
  });

  win.webContents.on("did-navigate", (_event, url) => {
    const current = workspaceStore.get(workspaceId);
    if (!current) return;

    workspaceStore.update(workspaceId, {
      pageUrl: url,
      lastSeenAt: Date.now()
    });
    syncWorkspaceIntoQueue(workspaceId);

    if (maybeForceAuthenticatedRunwayRedirect(workspaceId, "did-navigate")) {
      return;
    }

    if (shouldProbeWorkspaceLoginState(current) && current.authState !== "pending") {
      schedulePassiveLoginProbe(workspaceId, "页面已切换，正在确认登录状态");
    }
  });

  win.webContents.on("did-navigate-in-page", (_event, url) => {
    const current = workspaceStore.get(workspaceId);
    if (!current) return;

    workspaceStore.update(workspaceId, {
      pageUrl: url,
      lastSeenAt: Date.now()
    });
    syncWorkspaceIntoQueue(workspaceId);

    if (maybeForceAuthenticatedRunwayRedirect(workspaceId, "did-navigate-in-page")) {
      return;
    }

    if (shouldProbeWorkspaceLoginState(current) && current.authState !== "pending") {
      schedulePassiveLoginProbe(workspaceId, "页面已更新，正在确认登录状态");
    }
  });

  win.loadURL(preset.launchUrl);
  return workspaceStore.serialize(record);
}

function closeWorkspace(workspaceId) {
  const record = workspaceStore.get(workspaceId);
  if (!record || !record.browserWindow || record.browserWindow.isDestroyed()) {
    return false;
  }

  record.browserWindow.close();
  return true;
}

workspaceStore.on("changed", () => {
  notifyShellWorkspacesChanged();
});

queueRuntime.on("changed", () => {
  notifyShellQueueChanged();
  void systemActionRuntime.evaluate(queueRuntime.snapshot());
});

systemActionRuntime.on("changed", () => {
  notifyShellSystemActionsChanged();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createShellWindow();
  void systemActionRuntime.evaluate(queueRuntime.snapshot());

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createShellWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

ipcMain.handle("studio:get-bootstrap", () => {
  return {
    sitePresets,
    adapters: adapterRegistry.listManifests(),
    workspaces: workspaceStore.snapshot(),
    queueGroups: queueRuntime.snapshot(),
    systemActions: systemActionRuntime.snapshot(),
    shellSummary: {
      title: "Runway Studio Desktop",
      subtitle: "多个画布站点，一个桌面控制台",
      migrationState: "保留原网站页面逻辑，把多窗口、队列和系统动作统一收进桌面软件。"
    }
  };
});

ipcMain.handle("studio:open-workspace", (_event, presetId) => {
  return createWorkspaceWindow(presetId);
});

ipcMain.handle("studio:focus-workspace", (_event, workspaceId) => {
  return { ok: focusWorkspace(workspaceId) };
});

ipcMain.handle("studio:close-workspace", (_event, workspaceId) => {
  return { ok: closeWorkspace(workspaceId) };
});

ipcMain.handle("studio:set-shutdown-on-complete", async (_event, enabled) => {
  return systemActionRuntime.setShutdownOnComplete(enabled);
});

ipcMain.handle("studio:set-shutdown-delay", async (_event, seconds) => {
  return systemActionRuntime.setShutdownDelaySec(seconds);
});

ipcMain.handle("studio:cancel-pending-shutdown", async () => {
  return systemActionRuntime.cancelPendingShutdown("已取消本次自动关机");
});

ipcMain.on("workspace:metadata", (_event, payload) => {
  if (!payload || !payload.workspaceId) return;
  const current = workspaceStore.get(String(payload.workspaceId));
  if (!current) return;

  workspaceStore.update(current.id, {
    status: String(payload.status || current.status || "connected"),
    title: String(payload.title || current.title || current.name),
    pageUrl: String(payload.pageUrl || current.pageUrl || current.launchUrl),
    lastSeenAt: Date.now()
  });
  syncWorkspaceIntoQueue(current.id);
});

ipcMain.on("workspace:request-shell-focus", () => {
  if (!shellWindow || shellWindow.isDestroyed()) return;
  shellWindow.show();
  shellWindow.focus();
});
