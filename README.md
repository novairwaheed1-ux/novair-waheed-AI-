# NOVAIR AI

**NOVAIR AI** is a local-first personal autonomous AI assistant built for **macOS** and **Visual Studio Code**, featuring a ChatGPT-inspired dark workspace, real local **Ollama** streaming inference, **SQLite** multi-tier memory & conversation persistence, **Project Workspaces**, an **Autonomous Agent** with explicit tool permission gating, local file extraction, voice interaction, and a **Tauri 2** Rust desktop backend.

---

## Architecture Overview

- **Frontend (`src/`)**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons, `react-markdown`, `remark-gfm`, `highlight.js`.
- **Express + SQLite Bridge (`server.ts`, `server/*`)**: Runs on port `3000` with Node's built-in `node:sqlite` (`DatabaseSync`), local attachment parsing (`TXT`, `MD`, `JSON`, `CSV`, `PDF`, `DOCX`, code), Ollama SSE streaming (`/api/chat/stream`), model routing, and sandboxed tool execution.
- **Native Desktop Backend (`src-tauri/`)**: Tauri 2 Rust crate (`rusqlite`, `reqwest`, `tokio`, `tauri-plugin-shell`) with SQL migrations, Ollama probing/routing, path-confined tools, and macOS integrations (`Applications` inspection, `open -a`, native `say` TTS).

### Local Ollama Model Routing

NOVAIR AI connects to `http://localhost:11434` (configurable in Settings) and supports:
- **`sec-analyst:latest`** — General reasoning, planning, research, and explanations.
- **`qwen3-coder:30b`** — Programming, code analysis, debugging, and software architecture.

Three explicit modes are provided (`Auto`, `General`, `Coding`). Before switching between the two 30.5B models, NOVAIR sends `keep_alive: 0` to unload the inactive model so both 30.5B models are never silently loaded simultaneously.

---

## Exporting & Opening in Visual Studio Code on macOS

1. **Export / Clone the Project**:
   Download or extract the project folder onto your Mac (e.g. `~/Developer/novair-ai`).
2. **Open in Visual Studio Code**:
   ```bash
   cd ~/Developer/novair-ai
   code .
   ```
3. **Install Node Dependencies**:
   ```bash
   npm install
   ```
4. **Ensure Local Ollama is Running with Your Models**:
   ```bash
   ollama serve
   ollama list   # Verify sec-analyst:latest and qwen3-coder:30b
   ```
5. **Run Web / Express Development Mode (Port 3000)**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in Safari/Chrome or VS Code Simple Browser.

6. **Run Native macOS Tauri 2 Desktop App**:
   Install the Tauri CLI if not already installed globally (`cargo install tauri-cli` or `npm i -D @tauri-apps/cli`), then run:
   ```bash
   npm run tauri:dev
   ```
   To build the macOS `.app` / `.dmg` bundle:
   ```bash
   npm run tauri:build
   ```

---

## Features Verified vs. Requiring Local macOS Execution

- **Verified in Web / Express Sandbox**:
  - Complete ChatGPT-inspired obsidian dark & light theme UI (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`).
  - SQLite schema migrations, conversations, date grouping (*Today*, *Yesterday*, *Previous 7 Days*, *Older*), rename/delete/save, Projects, multi-tier Memories with duplicate & secret filtering, full-text local Search, Settings, and JSON Backup/Restore.
  - Local attachment parsing (`TXT`, `MD`, `JSON`, `CSV`, `PDF`, `DOCX`, code) via `/api/attachments/parse`.
  - Tool registry, path confinement, and explicit Approval Dialog flow.
- **Requires Local macOS Execution**:
  - Live token streaming from `http://localhost:11434` (`sec-analyst:latest` and `qwen3-coder:30b`).
  - `cargo check` / `npm run tauri:dev` / `npm run tauri:build` using Xcode and Rust 1.101.0.
  - Native macOS `/Applications` listing, `open -a` app launching, and macOS `say` / WebKit microphone permissions.

---

## NOVAIR Local Agent (macOS Device Control)

**NOVAIR Local Agent** (`local-agent/index.ts`) is an independent Node.js service that binds strictly to `127.0.0.1:47719` on your Mac so your browser session can safely execute real development, file, browser, and application tasks without Cloud Backend ever accessing your device.

### Step 1: Start NOVAIR Local Agent on macOS
```bash
# Optionally restrict permitted workspace roots (defaults to current project directory)
export NOVAIR_ALLOWED_DIRS="$HOME/Developer/my-project"

npm run agent:start
```
In Terminal, NOVAIR Local Agent displays its loopback URL (`http://127.0.0.1:47719`), permitted directories, and a **one-time Pairing Code** (e.g. `NV-A3F9-8C12`).

### Step 2: Pair with NOVAIR AI
1. Open the **Activity** panel (top-right button or `Agent Offline` badge).
2. Under **NOVAIR Local Agent**, paste the **Pairing Code** (`NV-XXXX-XXXX`) and click **Pair** (when running locally in `local_dev`, you can also click **Start & Pair Local Agent**).
3. Your browser receives an in-memory Bearer token (`localStorage` is never used for agent tokens) and connects a live `/ws` WebSocket stream for real-time process logs.

### Step 3: Manage the 5 Independent Permissions
Inside **Activity -> NOVAIR Local Agent**, toggle each capability independently:
1. **Read-Only Access** (`readOnly`, enabled by default): Browse permitted directories, read files, inspect project structure, search code, read logs, and list macOS apps.
2. **File Editing** (`fileEditing`): Create directories/files and apply edits with pre-approval diff previews and automatic timestamped backups inside `.novair-backups/`.
3. **Terminal Execution** (`terminalExecution`): Execute allowlisted CLI commands (`npm`, `npx`, `node`, `git`, `tsx`, `tsc`, `vite`, `cargo`, `rustc`, `python3`, `pytest`, `ls`, `pwd`, `head`, `tail`, `grep`, `rg`, `which`) with `shell: false`, live log streaming, and process **Stop** controls.
4. **Browser Control** (`browserControl`): Automate local Chrome/Chromium via `playwright-core` (open URLs, read DOM content, click, type, fill forms with pre-submit confirmation, capture screenshots). Automatically stops on CAPTCHA or password walls.
5. **macOS Apps** (`applicationControl`): Launch approved macOS apps (`Visual Studio Code`, `Terminal`, `Safari`, `Google Chrome`, `Finder`, etc.) and verify running status via `osascript`/`pgrep`.

### Security Guarantees
- **Loopback Only**: Binds strictly to `127.0.0.1` with explicit `Origin` + Private Network Access (`PNA`) validation.
- **No Root Execution**: Refuses to start as `root` / `UID 0`.
- **Command & Path Safety**: No shell interpolation (`shell: false`), blocked destructive commands (`sudo`, `rm`, `chmod`, `kill`, `curl`), stripped secret env vars, and symlink-checked path confinement blocking `.env*`, `.ssh`, `.aws`, `*.pem`, `*.key`, and `novair.db`.

