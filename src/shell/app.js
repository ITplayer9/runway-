"use strict";

const state = {
  shellSummary: null,
  sitePresets: [],
  adapters: [],
  workspaces: [],
  queueGroups: [],
  systemActions: null
};

function getFallbackBootstrap() {
  return {
    shellSummary: {
      title: "Runway Studio Desktop",
      subtitle: "多个画布站点，一个桌面控制台",
      migrationState: "保留网站原有页面逻辑，把多窗口、队列和系统动作统一收进桌面软件。"
    },
    sitePresets: [
      {
        id: "runway",
        name: "Runway",
        category: "Video Workflow",
        launchUrl: "https://app.runwayml.com/",
        adapterKey: "runwayAdapter",
        capabilities: ["queue-detection", "node-focus", "asset-download", "multi-window-handoff"],
        description: "当前优先接入站点，适合承接现有 Runway 自动化逻辑。"
      },
      {
        id: "comfyui",
        name: "ComfyUI",
        category: "Node Canvas",
        launchUrl: "http://127.0.0.1:8188/",
        adapterKey: "comfyUiAdapter",
        capabilities: ["node-discovery", "queue-sync"],
        description: "本地节点画布站点，适合验证多窗口协同。"
      },
      {
        id: "luma",
        name: "Luma",
        category: "Video Generation",
        launchUrl: "https://dream-machine.lumalabs.ai/",
        adapterKey: "lumaAdapter",
        capabilities: ["workspace-launch"],
        description: "候选云端画布站点，后续补齐适配器和动作映射。"
      }
    ],
    adapters: [
      {
        adapterKey: "runwayAdapter",
        implementationState: "priority",
        migrationSource: "优先迁移原扩展里的队列识别、节点聚焦和下载接力能力。"
      },
      {
        adapterKey: "comfyUiAdapter",
        implementationState: "planned",
        migrationSource: "桌面壳已就绪，后续补齐站点动作映射。"
      },
      {
        adapterKey: "lumaAdapter",
        implementationState: "planned",
        migrationSource: "先保留站点入口，后续补充真实适配器逻辑。"
      }
    ],
    workspaces: [],
    queueGroups: [],
    systemActions: {
      shutdownOnComplete: false,
      shutdownDelaySec: 60,
      queueSummary: {
        hasTasks: false,
        totalTasks: 0,
        completedTasks: 0,
        allComplete: false
      },
      pendingShutdown: {
        scheduled: false,
        platformSupported: true,
        phase: "idle",
        requestedAt: 0,
        executeAfterSec: 0,
        remainingSec: 0,
        message: "自动关机未开启"
      }
    }
  };
}

function formatRelativeTime(timestamp) {
  if (!timestamp) return "刚刚";
  const diff = Math.max(0, Date.now() - Number(timestamp));
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return `${sec || 1} 秒前`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  return `${day} 天前`;
}

function getStatusLabel(status) {
  if (status === "active" || status === "connected") return "已连接";
  if (status === "launching") return "启动中";
  if (status === "navigating") return "跳转中";
  return "待命";
}

function getTaskStatusLabel(status) {
  if (status === "running") return "运行中";
  if (status === "completed") return "已完成";
  return "等待中";
}

function getAuthLabel(authState) {
  if (authState === "pending") return "登录中";
  if (authState === "authenticated") return "已登录";
  if (authState === "cancelled") return "登录未完成";
  if (authState === "failed") return "登录失败";
  return "";
}

function getAdapterByKey(adapterKey) {
  return state.adapters.find((adapter) => adapter.adapterKey === adapterKey) || null;
}

function getAdapterStateLabel(adapter) {
  const mode = String(adapter && adapter.implementationState ? adapter.implementationState : "planned");
  if (mode === "priority") return "优先接入";
  if (mode === "active") return "已接入";
  return "候选站点";
}

function getAdapterStateClass(adapter) {
  const mode = String(adapter && adapter.implementationState ? adapter.implementationState : "planned");
  return mode === "priority" || mode === "active" ? "active" : "pending";
}

function getAuthPillClass(authState) {
  if (authState === "authenticated") return "active";
  if (authState === "cancelled" || authState === "failed") return "danger";
  return "pending";
}

function updateTopMetrics() {
  const presetCount = document.getElementById("preset-count");
  const workspaceCount = document.getElementById("workspace-count");
  const workspaceSummary = document.getElementById("workspace-summary");

  if (presetCount) presetCount.textContent = String(state.sitePresets.length);
  if (workspaceCount) workspaceCount.textContent = String(state.workspaces.length);

  if (workspaceSummary) {
    workspaceSummary.textContent = state.workspaces.length
      ? `当前已打开 ${state.workspaces.length} 个窗口`
      : "还没有打开任何窗口";
  }
}

function renderPresets() {
  const root = document.getElementById("preset-list");
  root.innerHTML = "";

  state.sitePresets.forEach((preset) => {
    const adapter = getAdapterByKey(preset.adapterKey);
    const card = document.createElement("article");
    card.className = "preset-card";

    const titleRow = document.createElement("div");
    titleRow.className = "preset-title-row";

    const left = document.createElement("div");
    const title = document.createElement("div");
    title.className = "preset-title";
    title.textContent = preset.name;
    const meta = document.createElement("div");
    meta.className = "preset-meta";
    meta.textContent = `${preset.category} · ${preset.adapterKey}`;
    left.appendChild(title);
    left.appendChild(meta);

    const status = document.createElement("span");
    status.className = `status-pill ${getAdapterStateClass(adapter)}`;
    status.textContent = getAdapterStateLabel(adapter);

    titleRow.appendChild(left);
    titleRow.appendChild(status);

    const description = document.createElement("p");
    description.className = "preset-description";
    description.textContent = preset.description;

    const actions = document.createElement("div");
    actions.className = "action-row";

    const openButton = document.createElement("button");
    openButton.className = "btn btn-primary";
    openButton.textContent = "打开窗口";
    openButton.disabled = !window.studioApi;
    openButton.addEventListener("click", async () => {
      if (!window.studioApi) return;
      await window.studioApi.openWorkspace(preset.id);
    });

    actions.appendChild(openButton);

    card.appendChild(titleRow);
    card.appendChild(description);
    card.appendChild(actions);
    root.appendChild(card);
  });
}

function renderWorkspaces() {
  const root = document.getElementById("workspace-list");
  root.innerHTML = "";
  updateTopMetrics();

  if (!state.workspaces.length) {
    const empty = document.createElement("div");
    empty.className = "workspace-card empty-card";
    empty.innerHTML = `
      <div class="workspace-title">还没有打开的工作窗口</div>
      <div class="workspace-meta">先从左侧选择一个站点，软件会为它开一个独立窗口。</div>
    `;
    root.appendChild(empty);
    return;
  }

  state.workspaces.forEach((workspace) => {
    const card = document.createElement("article");
    card.className = "workspace-card";

    const head = document.createElement("div");
    head.className = "workspace-head";

    const left = document.createElement("div");
    const title = document.createElement("div");
    title.className = "workspace-title";
    title.textContent = workspace.title || workspace.name;
    const meta = document.createElement("div");
    meta.className = "workspace-meta";
    meta.textContent = `${workspace.name} · ${getStatusLabel(workspace.status)} · ${formatRelativeTime(workspace.lastSeenAt)}`;
    left.appendChild(title);
    left.appendChild(meta);

    const status = document.createElement("span");
    status.className = `status-pill ${workspace.status === "active" || workspace.status === "connected" ? "active" : "pending"}`;
    status.textContent = getStatusLabel(workspace.status);

    head.appendChild(left);
    head.appendChild(status);

    const pageUrl = document.createElement("div");
    pageUrl.className = "workspace-meta";
    pageUrl.textContent = workspace.pageUrl || workspace.launchUrl;

    card.appendChild(head);
    card.appendChild(pageUrl);

    const authLabel = getAuthLabel(workspace.authState);
    if (authLabel || workspace.authWindowOpen) {
      const authRow = document.createElement("div");
      authRow.className = "workspace-auth-row";

      const pill = document.createElement("span");
      pill.className = `status-pill ${getAuthPillClass(workspace.authState)}`;
      pill.textContent = authLabel || "认证状态";

      const text = document.createElement("div");
      text.className = "workspace-meta";
      text.textContent = workspace.authMessage || "登录流程正在进行";

      authRow.appendChild(pill);
      authRow.appendChild(text);
      card.appendChild(authRow);
    }

    const actions = document.createElement("div");
    actions.className = "workspace-actions";

    const focusButton = document.createElement("button");
    focusButton.className = "btn";
    focusButton.textContent = "切到窗口";
    focusButton.disabled = !window.studioApi;
    focusButton.addEventListener("click", async () => {
      if (!window.studioApi) return;
      await window.studioApi.focusWorkspace(workspace.id);
    });

    const closeButton = document.createElement("button");
    closeButton.className = "btn btn-danger";
    closeButton.textContent = "关闭窗口";
    closeButton.disabled = !window.studioApi;
    closeButton.addEventListener("click", async () => {
      if (!window.studioApi) return;
      await window.studioApi.closeWorkspace(workspace.id);
    });

    actions.appendChild(focusButton);
    actions.appendChild(closeButton);

    card.appendChild(actions);
    root.appendChild(card);
  });
}

function renderQueue() {
  const root = document.getElementById("queue-groups");
  root.innerHTML = "";

  if (!state.queueGroups.length) {
    const empty = document.createElement("article");
    empty.className = "queue-group";
    empty.innerHTML = `
      <div class="queue-title">当前没有队列任务</div>
      <div class="queue-meta">打开站点窗口后，工作区状态会自动同步到这里。</div>
    `;
    root.appendChild(empty);
    return;
  }

  state.queueGroups.forEach((group) => {
    const card = document.createElement("article");
    card.className = "queue-group";

    const head = document.createElement("div");
    head.className = "queue-head";

    const left = document.createElement("div");
    const title = document.createElement("div");
    title.className = "queue-title";
    title.textContent = group.name;
    const meta = document.createElement("div");
    meta.className = "queue-meta";
    meta.textContent = `${group.tasks.length} 个任务 · 运行中 ${group.running}`;
    left.appendChild(title);
    left.appendChild(meta);

    head.appendChild(left);

    const tasks = document.createElement("div");
    tasks.className = "queue-tasks";

    group.tasks.forEach((task) => {
      const row = document.createElement("div");
      row.className = "queue-task";
      row.innerHTML = `
        <div class="queue-task-main">
          <div class="queue-task-name">${task.name}</div>
          <div class="queue-task-model">${task.model} · 重复 ${task.repeat}</div>
        </div>
      `;

      const pill = document.createElement("span");
      pill.className = `status-pill ${task.status === "running" || task.status === "completed" ? "active" : "pending"}`;
      pill.textContent = getTaskStatusLabel(task.status);
      row.appendChild(pill);
      tasks.appendChild(row);
    });

    card.appendChild(head);
    card.appendChild(tasks);
    root.appendChild(card);
  });
}

function renderShellSummary() {
  document.getElementById("shell-title").textContent = state.shellSummary.title;
  document.getElementById("shell-subtitle").textContent = state.shellSummary.subtitle;
  document.getElementById("migration-state").textContent = state.shellSummary.migrationState;
}

function renderStatusOverview() {
  const statusOverview = document.getElementById("status-overview");
  if (!statusOverview) return;

  if (!state.workspaces.length) {
    statusOverview.textContent = "等待打开工作窗口";
    return;
  }

  const authPending = state.workspaces.filter((workspace) => workspace.authState === "pending").length;
  if (authPending > 0) {
    statusOverview.textContent = `有 ${authPending} 个窗口正在登录中，系统会先检查主窗口是否真的已登录。`;
    return;
  }

  const authFailed = state.workspaces.filter((workspace) => workspace.authState === "cancelled" || workspace.authState === "failed").length;
  if (authFailed > 0) {
    statusOverview.textContent = `有 ${authFailed} 个窗口登录未完成，请回到对应窗口继续登录或重试。`;
    return;
  }

  const activeCount = state.workspaces.filter((workspace) => workspace.status === "active" || workspace.status === "connected").length;
  const summary = state.systemActions && state.systemActions.queueSummary ? state.systemActions.queueSummary : null;
  const taskText = summary && summary.hasTasks ? `，队列 ${summary.completedTasks}/${summary.totalTasks}` : "，队列待同步";
  statusOverview.textContent = `已连接 ${activeCount} 个窗口${taskText}`;
}

function renderSystemActions() {
  if (!state.systemActions) return;

  const checkbox = document.getElementById("shutdown-on-complete");
  const delayInput = document.getElementById("shutdown-delay");
  const status = document.getElementById("shutdown-status");
  const cancelButton = document.getElementById("shutdown-cancel");
  if (!checkbox || !delayInput || !status || !cancelButton) return;

  checkbox.checked = Boolean(state.systemActions.shutdownOnComplete);
  checkbox.disabled = !window.studioApi;

  const currentDelay = Number(state.systemActions.shutdownDelaySec || 60);
  if (String(delayInput.value) !== String(currentDelay)) {
    delayInput.value = String(currentDelay);
  }
  delayInput.disabled = !window.studioApi;

  const summary = state.systemActions.queueSummary || {};
  const pending = state.systemActions.pendingShutdown || {};
  const parts = [pending.message || "自动关机未开启"];

  if (summary.hasTasks) {
    parts.push(`任务 ${summary.completedTasks || 0}/${summary.totalTasks || 0}`);
  } else {
    parts.push("队列为空");
  }

  parts.push(`延迟 ${currentDelay} 秒`);
  status.textContent = parts.join(" · ");

  cancelButton.hidden = pending.phase !== "countdown";
  cancelButton.disabled = !window.studioApi;
}

function renderAll() {
  renderShellSummary();
  renderPresets();
  renderWorkspaces();
  renderQueue();
  renderStatusOverview();
  renderSystemActions();
  updateTopMetrics();
}

function bindActions() {
  const checkbox = document.getElementById("shutdown-on-complete");
  const delayInput = document.getElementById("shutdown-delay");
  const cancelButton = document.getElementById("shutdown-cancel");

  if (checkbox && window.studioApi) {
    checkbox.addEventListener("change", async () => {
      await window.studioApi.setShutdownOnComplete(checkbox.checked);
    });
  }

  if (delayInput && window.studioApi) {
    delayInput.addEventListener("change", async () => {
      const nextValue = Math.max(10, Math.min(3600, Math.floor(Number(delayInput.value || 60))));
      delayInput.value = String(nextValue);
      await window.studioApi.setShutdownDelaySec(nextValue);
    });
  }

  if (cancelButton && window.studioApi) {
    cancelButton.addEventListener("click", async () => {
      await window.studioApi.cancelPendingShutdown();
    });
  }
}

async function bootstrap() {
  const payload = window.studioApi ? await window.studioApi.getBootstrap() : getFallbackBootstrap();
  state.shellSummary = payload.shellSummary;
  state.sitePresets = payload.sitePresets || [];
  state.adapters = payload.adapters || [];
  state.workspaces = payload.workspaces || [];
  state.queueGroups = payload.queueGroups || [];
  state.systemActions = payload.systemActions || null;
  renderAll();
  bindActions();

  if (window.studioApi) {
    window.studioApi.onWorkspacesUpdated((workspaces) => {
      state.workspaces = Array.isArray(workspaces) ? workspaces : [];
      renderWorkspaces();
      renderStatusOverview();
    });

    window.studioApi.onQueueUpdated((queueGroups) => {
      state.queueGroups = Array.isArray(queueGroups) ? queueGroups : [];
      renderQueue();
      renderStatusOverview();
      renderSystemActions();
    });

    window.studioApi.onSystemActionsUpdated((systemActions) => {
      state.systemActions = systemActions || null;
      renderStatusOverview();
      renderSystemActions();
    });
  }
}

bootstrap().catch((error) => {
  console.error("Failed to bootstrap shell", error);
});
