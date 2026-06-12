# 🔧 Telecom Field Tech AI

> **AI-powered field technician application** combining Windows AI APIs (on-device OCR) with Foundry Local (agentic diagnostic workflow) — all running locally with **zero cloud dependency**.

---

## ⚠️ Disclaimer

**This application is a demonstration/proof-of-concept only.** It is intended solely to showcase the capabilities of on-device AI using Microsoft Foundry Local and Windows AI APIs in a telecom field technician scenario.

- **This is NOT a Microsoft licensed product or application.**
- **This is NOT an officially supported Microsoft offering.**
- **Use at your own risk.** No warranties, guarantees, or support are provided.
- This demo uses simulated AI services. In a production scenario, real Windows AI APIs and Foundry Local models would be required.
- Microsoft assumes no responsibility or liability for any use of this code.

---

![WinUI 3](https://img.shields.io/badge/Design-WinUI%203-blue)
![Electron](https://img.shields.io/badge/Runtime-Electron-47848F)
![Offline](https://img.shields.io/badge/Mode-100%25%20Offline-green)
![AI](https://img.shields.io/badge/AI-On--Device-purple)

---

## ✨ Features

| Feature | Technology |
|---------|-----------|
| **Equipment Label OCR** | Windows.Media.Ocr (on-device) |
| **Fault Diagnosis** | Foundry Local agentic pipeline |
| **Root Cause Analysis** | Multi-step AI reasoning chain |
| **Fix Recommendations** | Knowledge-base backed suggestions |
| **Work Order Generation** | Automated, exportable JSON |
| **Zero Cloud Dependency** | Fully offline operation |

## 🏗️ Architecture

```
┌──────────────────────────────────────────────────────────┐
│                    Electron App (WinUI 3)                  │
├────────────────────┬─────────────────────────────────────┤
│   Renderer Process │          Main Process               │
│   ┌──────────────┐ │  ┌─────────────────────────────────┐│
│   │  WinUI 3 UI  │ │  │  OCR Service                    ││
│   │  (HTML/CSS)  │ │  │  (Windows.Media.Ocr API)        ││
│   └──────┬───────┘ │  └─────────────┬───────────────────┘│
│          │ IPC     │                 │                    │
│   ┌──────┴───────┐ │  ┌─────────────┴───────────────────┐│
│   │  App Logic   │◄├──┤  Foundry Local Engine            ││
│   │  (app.js)    │ │  │  (Agentic Workflow Pipeline)     ││
│   └──────────────┘ │  │  ├─ Fault Analysis               ││
│                    │  │  ├─ Root Cause Diagnosis          ││
│                    │  │  ├─ Fix Recommendation            ││
│                    │  │  └─ Work Order Generation         ││
│                    │  └─────────────────────────────────┘│
└────────────────────┴─────────────────────────────────────┘
         ▲                         ▲
         │                         │
    No internet              DirectML (GPU)
    required                 accelerated
```

## 🚀 Quick Start

```bash
# Clone and install
cd telecom-field-tech
npm install

# Run the application
npm start

# Run in development mode (with DevTools)
npm run dev
```

## 🎯 Usage Workflow

1. **Scan Equipment** — Upload a photo of an equipment label or select a sample
2. **OCR Processing** — Windows AI extracts text on-device (no cloud)
3. **AI Diagnosis** — Foundry Local runs a 4-step diagnostic pipeline:
   - Fault signature analysis
   - Root cause determination  
   - Fix recommendation with parts & tools
   - Automated work order generation
4. **Export** — Save the work order as JSON for your ticketing system

## 📁 Project Structure

```
telecom-field-tech/
├── main.js                          # Electron main process
├── preload.js                       # Context bridge (secure IPC)
├── package.json
├── renderer/
│   ├── index.html                   # App shell (WinUI 3 layout)
│   ├── styles.css                   # WinUI 3 design system tokens
│   ├── app.js                       # Application logic & UI
│   └── assets/
│       ├── logo.svg                 # Custom app logo
│       └── sample-labels/           # Sample equipment data
│           ├── fiber-optic-panel.json
│           ├── network-switch.json
│           └── power-unit.json
├── services/
│   ├── ocr-service.js               # Windows AI OCR integration
│   └── foundry-local.js             # Foundry Local agentic engine
└── sample-files/
    ├── sample-work-order.json       # Example output
    └── README.md
```

## 🎨 Design Language

This app implements the **WinUI 3 / Fluent Design System**:

- **Mica material** — Subtle background layering
- **Acrylic** — Frosted glass effect on overlays
- **Rounded corners** — 8-16px radius on cards & buttons
- **Depth & shadows** — Elevation system for visual hierarchy
- **Accent gradients** — Blue-to-purple brand identity
- **Motion** — Smooth 250ms cubic-bezier transitions
- **Segoe UI Variable** — Native Windows typography
- **Dark theme** — Optimized for field use in low-light

## 🔒 Privacy & Security

- **100% on-device processing** — No data leaves the machine
- **No telemetry** — Zero analytics or tracking
- **No API keys needed** — Runs without any configuration
- **Context isolation** — Electron security best practices

## 📋 Requirements

- Windows 10/11 (for Windows AI APIs in production)
- Node.js 18+ 
- ~2GB RAM for AI models

## 🛠️ Technology Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Electron 31 |
| UI Framework | Vanilla HTML/CSS (WinUI 3 design) |
| OCR | Windows.Media.Ocr API (simulated in demo) |
| AI Engine | Foundry Local (simulated in demo) |
| GPU Acceleration | DirectML |
| Packaging | Electron Builder (optional) |

---

*Built as a demonstration — showcasing Windows AI + Foundry Local running entirely on-device for telecom field operations.*

## ⚖️ License & Legal

This project is provided "as-is" without warranty of any kind. This is **not** a Microsoft product, service, or officially supported application. It is a capability demonstration only. By using this code, you acknowledge that you do so entirely at your own risk.
