# Agent Instructions — Telecom Field AI Demo

## Overview

This is an Electron-based telecom field technician demo app that combines **Windows AI APIs** (on-device OCR) with **Foundry Local** (agentic LLM on NPU) for zero-cloud-dependency equipment diagnostics.

## Architecture

```
main.js                    → Electron main process, IPC handlers
preload.js                 → Context bridge (electronAPI namespace)
renderer/
  index.html               → App shell, WinUI 3 layout
  styles.css               → WinUI 3 design tokens (dark + light themes)
  app.js                   → UI logic, navigation, OCR/diagnosis flow
  assets/
    logo.svg, logo.ico     → Contoso Telecom branding
    sample-labels/*.json   → Quick-load structured sample data
services/
  ocr-service.js           → Windows.Media.Ocr via PowerShell bridge + Tesseract.js fallback
  foundry-local.js         → Foundry Local API client (dynamic URL discovery, NPU preference)
  windows-ocr-bridge.ps1   → PowerShell script calling WinRT OCR API
sample-files/
  test-scenarios/*.png     → Test images for OCR (800x500, Arial 13pt, white bg)
  Field-AI-Demo-Guide.docx → Leadership demo guide
```

## Key Technical Decisions

### OCR (services/ocr-service.js)
- **Primary**: Windows.Media.Ocr WinRT API accessed via PowerShell bridge script
- **Fallback**: Tesseract.js (if not on Windows 11)
- **Bridge path resolution**: In packaged exe, the .ps1 lives in `resources/services/` (extraResources). In dev mode, it's in `services/` relative to project root
- **Post-processing**: `_postProcessOcr()` fixes common misreads (�→0, ß→0, "Equipment 10:"→"Equipment ID:")
- **Parsing**: Regex-based field extraction with multiline support for labels where value is on the next line

### Foundry Local (services/foundry-local.js)
- **URL Discovery**: Runs `foundry service status` CLI, parses URL from output. Falls back to port scanning (58314, 5272, 8080)
- **Model Selection**: Prioritizes NPU+tools > NPU > CPU+tools > any. Preferred model: `qwen2.5-7b-instruct-qnn-npu:2`
- **API**: OpenAI-compatible at `http://127.0.0.1:{port}/v1/chat/completions`
- **Qwen3 quirk**: Strip `<think>...</think>` blocks before JSON parsing
- **Timeout**: 180s for first NPU load, subsequent calls are <5s

### Electron Configuration
- `titleBarStyle: 'hidden'` with `titleBarOverlay` for native window controls
- CSS must add `padding-right: 140px` to titlebar content to avoid overlap with min/max/close
- `contextIsolation: true`, `nodeIntegration: false` — all Node.js work in main process via IPC
- Theme toggle persists to localStorage and sends IPC to update native titlebar color

### Packaging (electron-builder)
- `asarUnpack`: services/windows-ocr-bridge.ps1 (PowerShell can't execute from inside asar)
- `extraResources`: Same .ps1 copied to resources/services/ as belt-and-suspenders
- Build to non-OneDrive temp dir to avoid EBUSY locks, then copy output back

## Design System

WinUI 3 dark theme with light mode toggle. Key tokens in styles.css:
- Typography: Segoe UI Variable, size ramp from --type-caption (12px) to --type-title (28px)
- Spacing: 4/8/12/16/24/32px scale
- Corner radii: 4/8/12px
- Colors: CSS custom properties under `:root` (dark) and `body.light` (light override)
- Motion: 150ms ease for interactions, 300ms for page transitions

## Commands

```bash
npm install                    # Install dependencies
npx electron .                # Run in dev mode
npx electron-builder --win    # Build Windows exe (outputs to dist/)
```

## Adding Features

### New IPC endpoint
1. Add handler in `main.js`: `ipcMain.handle('channel-name', async (event, args) => {...})`
2. Expose in `preload.js`: add to `contextBridge.exposeInMainWorld('electronAPI', {...})`
3. Call from renderer: `await window.electronAPI.channelName(args)`

### New navigation view
1. Add nav button in `index.html` inside `.nav-section`
2. Add view div with `class="view" id="view-{name}"`
3. Add click handler and `switchView()` call in `app.js`

### Modifying OCR parsing
- Edit `_parseOcrText()` in `services/ocr-service.js`
- Add new regex patterns to field extraction
- Test with: `node -e "const O=require('./services/ocr-service'); ..."`

### Changing the LLM prompt
- Edit the system/user messages in `foundry-local.js` `diagnose()` method
- The prompt instructs the LLM to return JSON with specific schema (diagnosis, recommendations, workOrder)

## Test Images

Generated with System.Drawing (PowerShell):
- 800×500px, white background, Arial 13pt for OCR clarity
- Contain structured equipment labels with ID, manufacturer, model, serial, location, specs
- To regenerate: see the pattern in the git history or create new PNGs with clear monospace text

## Prerequisites for Running

- Windows 11 with NPU hardware (Snapdragon X, Intel Core Ultra)
- Node.js 18+
- Foundry Local installed and running (`foundry service start`)
- NPU model downloaded: `foundry model pull qwen2.5-7b-instruct-qnn-npu`
