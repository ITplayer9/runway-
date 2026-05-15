# Migration Plan

## Goal

Move the current Runway browser extension into a desktop orchestration product without changing the target site's own workflow logic.

## Current extension to desktop mapping

### 1. Overlay UI

- Current source: `runway_overlay_extension/content.js`
- Future home: `src/shell/*`
- Change:
  - page-local floating overlay becomes the desktop control center
  - external site windows only keep a small injected status badge

### 2. Queue runtime

- Current source: task state, retry, timeout, status detection inside `content.js`
- Future home: `src/core/queue-runtime/*`
- Change:
  - state moves out of page `localStorage`
  - shell process becomes the source of truth
  - site windows report node state upward
  - first prototype module now exists as `src/core/queue-runtime.js`

### 3. Multi-window sync

- Current source: `chrome.storage.local` snapshots and handoff signals
- Future home: Electron main process memory store plus persisted project storage
- Change:
  - no browser-extension messaging required
  - all workspace windows are first-class desktop sessions
  - first prototype module now exists as `src/core/workspace-store.js`

### 4. Downloads

- Current source: `background.js` and content-script download handling
- Future home: Electron main process download service
- Change:
  - save path and naming strategy live in desktop settings
  - same service can handle all supported sites

### 5. Site-specific selectors

- Current source: Runway DOM discovery in `content.js`
- Future home: `src/adapters/runway/*`
- Change:
  - separate adapter contract per site
  - shared queue core stays site-agnostic
  - first adapter contract now exists in `src/core/adapter-contract.js`
  - first adapter registry now exists in `src/adapters/index.js`

## Recommended extraction order

1. Define adapter contract:
   - `detectTasks()`
   - `focusTask()`
   - `submitTask()`
   - `readTaskState()`
   - `collectAssets()`
2. Move queue state machine into shared desktop core.
3. Re-implement Runway using the adapter contract.
4. Replace mock shell queue with real workspace events.
5. Add more site presets once Runway is stable.
