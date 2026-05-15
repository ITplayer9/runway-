# Runway Studio Desktop

Desktop prototype for turning the current browser plugin workflow into a multi-site automation workspace.

## What this prototype does

- Opens a white-theme desktop control center
- Lets you launch multiple external canvas workspaces in separate windows
- Injects a lightweight workspace badge into those windows without changing the page's own logic
- Keeps a central list of open workspaces, queue groups, and migration notes

## Why Electron

This prototype targets Electron because the current direction needs:

- multiple desktop windows
- loading external web apps unchanged
- controlled script injection
- a central automation shell coordinating many browser-like workspaces

## Project structure

- `electron/main.js`: creates the shell window and the site workspace windows
- `electron/preload.js`: secure bridge for the desktop shell UI
- `electron/workspace-preload.js`: injects a small status badge into external site windows
- `src/shared/site-presets.js`: adapter registry and candidate site definitions
- `src/shell/*`: the desktop control center UI

## Run it

```bash
npm install
npm start
```

## Next migration steps

1. Extract queue/state/download logic from the extension into a shared automation core.
2. Move Runway node discovery into a `runwayAdapter`.
3. Replace the current mock queue in the shell with real cross-window runtime state.
4. Add site-specific selector profiles for more canvas products.
