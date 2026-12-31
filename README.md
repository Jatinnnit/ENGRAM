# ENGRAM

**ENGRAM helps developers remember how they solved a bug and pick up where they left off.** Paste an error to find earlier attempts, see what failed, and review the fix you confirmed last time.

[Try ENGRAM in your browser](https://meet-ramjiyani-10.github.io/engram/) · [Download source ZIP](https://github.com/Jatinnnit/ENGRAM/archive/refs/heads/main.zip) · [Download the 40-second video](https://raw.githubusercontent.com/Jatinnnit/ENGRAM/main/docs/demo/ENGRAM-Hackmas.mp4) · [Feature guide](docs/FEATURES.md)

## What is ENGRAM?

Imagine your app stops letting people sign in. You fixed this last month, but you can’t remember which change worked. Was it a cookie setting? An expired login token? Which ideas did you already rule out?

ENGRAM is a searchable notebook for that work. It keeps the error, the steps you tried and their results together. When a similar error comes back, ENGRAM explains why an earlier case looks relevant. If the message is too vague, it says **No reliable match**.

You can also save the tabs, notes and screenshots you were using. When you return, open a saved workspace to see your next step, or replay a **Focus Session** to see what was on screen before the error. You choose when to start capturing and which window to share.

## Try it in one minute

The [live demo](https://meet-ramjiyani-10.github.io/engram/) includes fictional examples. You don’t need an account, an API key or an installation.

1. On **Home**, click **Missing cookie**. Read the failed attempts beside the recorded fix.
2. Click **Expired token**. Both examples show the same sign-in error code, **401**, but the details point to different causes.
3. Click **Ambiguous**. See why the number alone isn’t enough to recommend a fix.
4. Open the [sample replay](https://meet-ramjiyani-10.github.io/engram/#/focus?id=demo) and step through the screenshots to see what happened.

![A missing cookie error matched to two failed attempts and a recorded fix](docs/demo/02-match.png)

## How to use ENGRAM on your own work

**If you already know the solution**, open **Debug Memory**, switch to **Personal**, and choose **New case**. Save the error, what you changed and how you checked the result. Next time, paste the error on Home to look it up.

**If you’re still investigating**, use the [desktop app](#download-and-run-engram-desktop) and run your tests through ENGRAM with `engram run npm test`. If a failed test later passes, ENGRAM shows the files that changed. You decide which changes helped. A passing test alone can’t tell you that.

| Choose a version | What you can try |
| --- | --- |
| [Web demo](https://meet-ramjiyani-10.github.io/engram/) | Search sample cases, explore the graph and replay a debugging session. Personal data stays in this browser profile. |
| Desktop | Add global shortcuts, clipboard lookup, the system tray and access to local command history. |
| Desktop with Python engine | Add private Focus Session recording, local OCR, semantic search and shared engine workspaces. |

## Download and run ENGRAM Desktop

### Windows

1. Install [Node.js 24 with npm](https://nodejs.org/en/download). For the full local engine, also install [Python 3.12](https://www.python.org/downloads/).
2. [Download ENGRAM](https://github.com/Jatinnnit/ENGRAM/archive/refs/heads/main.zip), select **Extract All**, and open the extracted folder containing `package.json`. This is a source distribution.
3. **Optional engine setup** — run `Start.bat` first. Wait for the browser dashboard to show **OCR available** and **Semantic ready**. Press Enter in its terminal to stop the initial setup services.
4. Double-click **Desktop.bat**. Keep its terminal open. First launch needs internet to download dependencies. Later launches reuse them and start the engine if its virtual environment exists.

### Terminal setup

With Git and Node.js 24 installed, run these commands instead of downloading the ZIP. See the [engine setup guide](docs/portable-start.md) for Python prerequisites and platform support.

```sh
git clone https://github.com/Jatinnnit/ENGRAM.git
cd ENGRAM
npm ci --include=dev
npm run desktop
```

After a source update, quit ENGRAM from the tray and rerun `npm ci --include=dev`. If startup fails, check that ports 8765 and 8766 are available. Use `npm.cmd` in PowerShell if it blocks the npm script.

### Your first desktop session

- **Ctrl+Shift+E** opens Quick Access. Try a demo error or choose a screen or window to capture.
- **Ctrl+Shift+D** looks up clipboard text on demand. **Esc** dismisses Quick Access.
- Closing the dashboard keeps ENGRAM in the tray. Right-click the tray icon to see shortcut availability or quit.

Desktop and [localhost](http://127.0.0.1:8765/) share personal debug cases and recorded command history. With the engine connected they also share engine workspaces, screenshots and Focus Sessions. Clearing shared records affects both clients. Preferences and candidate dismissals stay in each profile. The public site and extension have separate libraries.

## Record a real debugging session

Paste an error on Home. Try **Missing cookie**, **Expired token** and **Ambiguous** in demo mode. The browser normalizes noisy stack traces locally and shows the evidence for each match. See [all implemented features](docs/FEATURES.md), [measured results and limits](docs/fingerprint-benchmark.md) (47 curated queries), and [where to work next](docs/NEXT.md).

With Node 24, run `npm link --ignore-scripts` once in this checkout to put the local CLI on PATH, or follow the [portable startup guide](docs/portable-start.md). Start the local app, change to your Git project, then run the same command before and after a change.

```sh
engram run npm test
```

On Windows use `engram.cmd` if PowerShell blocks npm shims. The wrapper forwards output and exit status. It records a failure and links subsequent runs of the same command from the same working directory. Home → Personal lists local investigations. Expand a run to inspect the command, file names, Node version, commit and results. Only confirm changes after checking what caused the pass. No detected change means no proposed code fix. A saved case can warn about different commits or runtimes seen in later recorded investigations.

The wrapper examines the last 32 KiB of command output, storing recognized diagnostic categories and a digest of a single specific normalized diagnostic when available. A generic error alone cannot identify a fix. It records pre-run Git state, including up to 100 eligible changed paths and file hashes within a 32 MiB budget. Git metadata, filenames and hashes can still be sensitive. Unencrypted command history stays in the local ENGRAM data directory under `runs`. The local Home feed shows the latest 50 investigations and up to 30 runs each. Remove individual histories from Home or clear them in Privacy. CLI history is separate from a confirmed case.

Export a reviewed capsule from Debug Memory. Run `engram share reviewed.json` in your project to create a sanitized JSON copy in `.engram/capsules/`. Review before adding to Git. ENGRAM never commits or pushes it. Teammates can import the capsule from their checkout.

The workspace graph uses a force simulation. Drag a node to pull its neighbors, click to focus, or drag the background to pan. Labels without room are hidden until you hover or zoom. Reset restores the initial layout.

## Debug Memory

Open **Debug Memory** (`/#/debug`) and try **Missing cookie**, **Expired token** and **Status only**. The first two examples rank different investigations for HTTP 401. The last shows why a status code alone is weak evidence. Demo mode contains four fictional cases and a reset button.

1. Switch to **Personal** to keep your own cases. Paste a short error signature, choose **New case**, then record what changed and the observed result. Mark each attempt failed, unverified or resolved. Resolution is user-reported.
2. During a local Focus Session, ENGRAM compares incoming OCR with personal cases and shows matching evidence in the app. From replay, use **Check in Debug Memory** to review a capture before creating a case. Review copied text for private details. Deleting a session does not delete independently saved case text.
3. **View graph** connects attempts to their results. **Debugging Time Machine** highlights word differences between recorded messages or between two captures in Focus replay. Differences do not establish causation.
4. **Export capsule** lets you edit a copy and exclude attempts. Inspect the JSON before sharing it. Screenshots, local IDs and timestamps are excluded. Secret checks are heuristic. **Import capsule** previews the text and saves a new case in the current library only after confirmation.

Matching uses normalized error text, HTTP status, route and diagnostic words. It runs in the browser without an API key or model. A different message, noisy OCR or a common status can miss a case or return a misleading match. The local app stores personal cases unencrypted in `engram-cases.json` in the ENGRAM data directory. The web demo and extension use browser storage. Cases are separate from workspace JSON and Focus ZIP backups. Each library supports up to 100 cases with 30 attempts each, subject to browser quota. Capsules are limited to 64 KiB.

Run `node --test tests/incidents.test.mjs` for matcher, persistence and capsule checks. With the local dev server running, use `$env:ENGRAM_DEBUG_TEST='1'; npm.cmd test` in a fresh PowerShell window for the isolated browser suite.

## Try the standalone demo

With Node.js 24 and npm 11, run these commands from the repository root.

```powershell
npm ci
npm run build
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort
```

Open `http://127.0.0.1:4173/` and follow the compact **Try the ENGRAM demo** guide. Search for `HTTP 401`, `connection refused`, `No module named pandas`, `TypeError`, or `confusion matrix` to inspect the five synthetic screenshots. Open **Focus Sessions** to replay the authentication and cookie investigation, or try **What happened before the database error?** in **Ask ENGRAM**.

The demo opens immediately with generated screenshots, precomputed OCR and keyword search. In the web app, choose **Enable on-device AI** to download MiniLM and add semantic retrieval. Choose **Try with your screenshot** to run English OCR in the browser, review the extracted text and save the workspace. Screenshots, notes and search queries stay in the browser. The hosted web app and extension work without the Python engine.

![Replay of the synthetic HTTP 401 investigation](docs/demo/06-replay.png)

![Connections between workspaces in Memory Graph](docs/demo/07-graph.png)

## Core features

| Feature | What you can do |
| --- | --- |
| Workspace recovery | Save task notes, a next step, selected links and an optional screenshot. Review evidence and reopen chosen links. |
| Search and Ask ENGRAM | Find saved evidence by keyword, time and detected errors. The local engine or browser MiniLM adds hybrid semantic retrieval. Ask returns evidence and saved actions. |
| Focus Sessions | With the local engine, explicitly share a tab or window and capture changed stills. Pause, stop, review and retain captures. Replay them using the filmstrip, keyboard, OCR search and error markers. |
| Privacy and portability | Manage personal data in Privacy. Export or import workspace JSON and use versioned Focus Session ZIP backups in local mode. |

## Architecture

```mermaid
flowchart LR
    Browser["React + TypeScript UI"]
    Browser -->|"Web app"| Indexed["IndexedDB workspaces, images and vectors"]
    Browser -->|"On demand"| Workers["MiniLM WASM and Tesseract workers"]
    Browser -->|"Lightweight extension"| Local["Browser storage"]
    Browser -->|"Standalone demo"| Fixtures["Synthetic screenshots + precomputed OCR"]
    Desktop["Electron dashboard and Quick Access"] --> Browser
    Browser -->|"Local app"| Proxy["Vite loopback proxy"]
    Proxy --> Files["Shared debug cases and CLI history"]
    Proxy --> Engine["FastAPI + Uvicorn"]
    Engine --> DB["SQLite, screenshots and thumbnails"]
    Engine --> OCR["RapidOCR + ONNX Runtime"]
    Engine --> Model["MiniLM embeddings via Sentence Transformers"]
```

The frontend uses React, TypeScript, React Router, Vite and Tailwind CSS. The Manifest V3 extension reuses the browser UI. The optional Python engine runs RapidOCR and a CPU embedding model locally, and uses SQLite and local JPEG files for persistence.

## Windows browser and engine setup

Install Python 3.12, Node.js 24 and npm 11. Double-click `Start.bat` or run:

```powershell
powershell.exe -NoProfile -File .\Start.ps1
```

On first run the launcher creates `backend/.venv`, installs the pinned dependencies and waits for both local services. First setup needs internet for the packages and embedding weights. Later runs can use the cached model. Keep the terminal open and press Enter to stop the services it started.

At `http://127.0.0.1:8765/`, check the sidebar for **OCR available** and **Semantic ready**. You can upload, drop, paste or capture one screenshot when saving a workspace. In **Focus Sessions**, choose a duration and interval, then select a source in the native browser chooser. Pause keeps sharing open and stops new captures. Stop releases the source and opens review. See the [native acceptance steps](docs/PHASE4_REPORT.md#manual-browser-screen-sharing-acceptance).

For frontend development, run `npm ci` followed by `npm run dev`. If the engine is unavailable, the application falls back to the browser library.

## Browser extension

1. Run `npm ci` and `npm run build:extension`.
2. Open `chrome://extensions` or `brave://extensions`, enable **Developer mode** and choose **Load unpacked**.
3. Select `dist-extension/`, then click the ENGRAM extension action to open the library.
4. In **Save workspace**, use **List tabs to choose from** to select the pages to save. Rebuild and reload the extension after source changes.

The extension uses the `tabs` permission to read current-window tab titles and URLs when requested and to reopen selected pages. It uses a separate storage origin from the website.

## Privacy and backups

- The local engine stores records and images under `%LOCALAPPDATA%\ENGRAM`. Set `ENGRAM_DATA` to an absolute directory outside the repository to change this. The browser library and preferences stay in that browser profile. Clearing site data removes those browser records.
- Capture needs explicit approval in the browser. Focus Sessions save still screenshots and use no audio. Sensitive information visible in the shared source can appear in a capture. Stop sharing, then review, delete or retain individual captures.
- **Privacy** exports and imports workspace JSON, including legacy workspace exports. If browser workspaces predate the local engine, **Move browser sessions to local engine** provides a separate migration flow.
- **Focus Session backups** in Privacy exports one completed session per ZIP. Version 1 preserves timestamps, notes, saved next action, approved links, OCR and JPEGs. Restore keeps existing sessions, rejects malformed files and rebuilds embeddings locally. The backups and local data are unencrypted. Keep exports out of public directories and Git.
- The demo uses synthetic records. The app keeps demo and personal search, replay and exports separate.
- The standalone web app saves personal workspaces, screenshots and search vectors in IndexedDB. Use **Privacy → Move older browser records to IndexedDB** to migrate existing records after verification. Privacy also offers removal of the downloaded model and OCR language data. ENGRAM does not encrypt browser storage.

## Measured retrieval results

The Phase 3 benchmark used five synthetic OCR screens and seven labeled queries, with five warm runs per query and four CPU inference threads. This small fixture benchmark measures local retrieval and does not establish accuracy on personal data.

| Model | Top 1 / top 3 | Median warm query | Fixture indexing | Resident / peak working set |
| --- | --- | ---: | ---: | ---: |
| MiniLM (default) | 7/7 / 7/7 | 9.6 ms | 111.1 ms | 469 / 471 MiB |
| BGE | 7/7 / 7/7 | 31.9 ms | 457.3 ms | 760 / 760 MiB |

The figures include the Python process and OCR/model memory. The query timings exclude HTTP and browser debouncing. See the [Phase 3 benchmark report](docs/PHASE3_REPORT.md#retrieval-benchmark) for query-level results and methodology.

## Deployment and verification

The [GitHub Pages workflow](https://github.com/Meet-Ramjiyani-10/engram/blob/main/.github/workflows/pages.yml) builds a pinned commit of this repository with Node.js 24 and publishes `dist/`. To publish a new app version, update the checkout `ref` in that workflow. The hosted app uses hash routes and needs no Python server, credentials or environment variables.

Run `npm run build` and `npm run build:extension` for build checks. With the development server running, use `npm test` for browser smoke tests. For actual browser OCR and MiniLM verification, see the [Phase 6 report](docs/PHASE6_REPORT.md).

## Where to work next

Start by trying to break `engram run npm test` on a throwaway Git repo before adding features — see the full [validation checklist, fix order, teammate test, and next engineering tasks](docs/NEXT.md). Fix issues in this order: **leaked secrets → broken commands → wrong matches → display issues**.

For a complete overview of what has already been built, see [docs/FEATURES.md](docs/FEATURES.md).

## Limitations and future scope

- Screen sharing depends on the browser and OS. Focus Session recording and private replay require the Python engine. The standalone web app supports a single screenshot from the browser chooser and English OCR.
- Command history in Home → Personal currently requires the local Vite development server. The `engram run` CLI records runs locally even with the app closed.
- OCR and visual change detection can miss small changes or merge words. Background timers and slow processing can reduce capture frequency. Focus capture uses single-flight processing and skips ticks while a frame is in progress.
- Ask ENGRAM interprets a limited set of query patterns. Its chronology describes saved records and its actions come from saved notes. It uses no generative model.
- Focus backups are one session per file and require local disk space for transfer and restore. Workspace JSON and Focus ZIP remain separate formats.
- Native macOS and Linux launcher execution has not yet been verified on physical machines.
- Future work should validate the main loop on real repositories, expand the fingerprint benchmark beyond curated fixtures, and improve candidate-review clarity. See [docs/NEXT.md](docs/NEXT.md).
