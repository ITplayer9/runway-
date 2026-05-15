"use strict";

const { EventEmitter } = require("node:events");
const { execFile } = require("node:child_process");

function runCommand(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, (error, stdout, stderr) => {
      if (error) {
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function isCompletedStatus(status) {
  return String(status || "").trim().toLowerCase() === "completed";
}

function summarizeQueue(queueGroups) {
  const groups = Array.isArray(queueGroups) ? queueGroups : [];
  const tasks = [];

  for (const group of groups) {
    if (!group || !Array.isArray(group.tasks)) continue;
    for (const task of group.tasks) {
      if (task && typeof task === "object") tasks.push(task);
    }
  }

  return {
    hasTasks: tasks.length > 0,
    totalTasks: tasks.length,
    completedTasks: tasks.filter((task) => isCompletedStatus(task.status)).length,
    allComplete: tasks.length > 0 && tasks.every((task) => isCompletedStatus(task.status))
  };
}

function clampDelay(value) {
  return Math.max(10, Math.min(3600, Math.floor(Number(value || 60))));
}

class SystemActionRuntime extends EventEmitter {
  constructor() {
    super();
    this.preferences = {
      shutdownOnComplete: false,
      shutdownDelaySec: 60
    };
    this.queueSummary = summarizeQueue([]);
    this.pendingShutdown = {
      scheduled: false,
      platformSupported: process.platform === "win32" || process.platform === "linux",
      phase: "idle",
      requestedAt: 0,
      executeAfterSec: 0,
      remainingSec: 0,
      message: "自动关机未开启"
    };
    this.completionHandled = false;
    this.lastQueueGroups = [];
    this.countdownTimer = null;
  }

  snapshot() {
    return {
      shutdownOnComplete: Boolean(this.preferences.shutdownOnComplete),
      shutdownDelaySec: Number(this.preferences.shutdownDelaySec || 60),
      queueSummary: { ...this.queueSummary },
      pendingShutdown: { ...this.pendingShutdown }
    };
  }

  async setShutdownOnComplete(enabled) {
    this.preferences.shutdownOnComplete = Boolean(enabled);

    if (!this.preferences.shutdownOnComplete) {
      this.completionHandled = false;
      await this.cancelPendingShutdown("已关闭自动关机");
      return this.snapshot();
    }

    this.pendingShutdown.message = "等待全部任务完成";
    this.emitChange();
    return this.evaluate(this.lastQueueGroups);
  }

  async setShutdownDelaySec(seconds) {
    this.preferences.shutdownDelaySec = clampDelay(seconds);

    if (this.pendingShutdown.phase === "countdown") {
      await this.cancelPendingShutdown("已重置倒计时");
      this.completionHandled = false;
      return this.evaluate(this.lastQueueGroups);
    }

    this.emitChange();
    return this.snapshot();
  }

  async cancelPendingShutdown(message) {
    this.clearCountdownTimer();

    this.pendingShutdown.scheduled = false;
    this.pendingShutdown.phase = "idle";
    this.pendingShutdown.requestedAt = 0;
    this.pendingShutdown.executeAfterSec = 0;
    this.pendingShutdown.remainingSec = 0;
    this.pendingShutdown.message = message || "已取消自动关机";
    this.emitChange();
    return this.snapshot();
  }

  async evaluate(queueGroups) {
    this.lastQueueGroups = Array.isArray(queueGroups) ? JSON.parse(JSON.stringify(queueGroups)) : [];
    this.queueSummary = summarizeQueue(queueGroups);

    if (!this.preferences.shutdownOnComplete) {
      if (this.pendingShutdown.phase === "countdown") {
        await this.cancelPendingShutdown("自动关机未开启");
      } else {
        this.pendingShutdown.message = "自动关机未开启";
        this.emitChange();
      }
      return this.snapshot();
    }

    if (!this.queueSummary.hasTasks) {
      this.completionHandled = false;
      if (this.pendingShutdown.phase === "countdown") {
        await this.cancelPendingShutdown("队列为空，已取消关机倒计时");
      } else {
        this.pendingShutdown.message = "等待任务进入队列";
        this.emitChange();
      }
      return this.snapshot();
    }

    if (!this.queueSummary.allComplete) {
      this.completionHandled = false;
      if (this.pendingShutdown.phase === "countdown") {
        await this.cancelPendingShutdown("检测到仍有任务运行，已取消关机倒计时");
      } else {
        this.pendingShutdown.message = "等待全部任务完成";
        this.emitChange();
      }
      return this.snapshot();
    }

    if (!this.pendingShutdown.platformSupported) {
      this.pendingShutdown.message = "当前系统暂不支持自动关机命令";
      this.emitChange();
      return this.snapshot();
    }

    if (this.pendingShutdown.phase === "countdown" || this.pendingShutdown.phase === "executing") {
      this.emitChange();
      return this.snapshot();
    }

    if (this.completionHandled) {
      this.pendingShutdown.phase = "executing";
      this.pendingShutdown.message = "关机命令已发送";
      this.emitChange();
      return this.snapshot();
    }

    this.startCountdown();
    return this.snapshot();
  }

  startCountdown() {
    const delaySec = clampDelay(this.preferences.shutdownDelaySec);
    this.clearCountdownTimer();

    this.pendingShutdown.scheduled = true;
    this.pendingShutdown.phase = "countdown";
    this.pendingShutdown.requestedAt = Date.now();
    this.pendingShutdown.executeAfterSec = delaySec;
    this.pendingShutdown.remainingSec = delaySec;
    this.pendingShutdown.message = `所有任务已完成，将在 ${delaySec} 秒后关机`;
    this.emitChange();

    this.countdownTimer = setInterval(() => {
      if (this.pendingShutdown.remainingSec <= 1) {
        this.clearCountdownTimer();
        this.pendingShutdown.remainingSec = 0;
        this.pendingShutdown.phase = "executing";
        this.pendingShutdown.message = "正在执行关机命令";
        this.emitChange();
        void this.executeShutdownCommand();
        return;
      }

      this.pendingShutdown.remainingSec -= 1;
      this.pendingShutdown.message = `所有任务已完成，将在 ${this.pendingShutdown.remainingSec} 秒后关机`;
      this.emitChange();
    }, 1000);
  }

  async executeShutdownCommand() {
    try {
      if (process.platform === "win32") {
        await runCommand("shutdown", ["/s", "/t", "0", "/c", "Runway Studio Desktop: all tasks completed"]);
      } else if (process.platform === "linux") {
        await runCommand("shutdown", ["-h", "now"]);
      } else {
        throw new Error("unsupported platform");
      }

      this.pendingShutdown.scheduled = false;
      this.pendingShutdown.message = "关机命令已发送";
      this.completionHandled = true;
      this.emitChange();
    } catch (error) {
      this.pendingShutdown.scheduled = false;
      this.pendingShutdown.phase = "idle";
      this.pendingShutdown.requestedAt = 0;
      this.pendingShutdown.executeAfterSec = 0;
      this.pendingShutdown.remainingSec = 0;
      this.pendingShutdown.message = `关机命令失败：${error && error.message ? error.message : String(error)}`;
      this.completionHandled = false;
      this.emitChange();
    }
  }

  clearCountdownTimer() {
    if (!this.countdownTimer) return;
    clearInterval(this.countdownTimer);
    this.countdownTimer = null;
  }

  emitChange() {
    this.emit("changed", this.snapshot());
  }
}

module.exports = {
  SystemActionRuntime
};
