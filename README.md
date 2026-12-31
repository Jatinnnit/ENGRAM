# ENGRAM

ENGRAM is a local digital memory for interrupted work. Save the task, where you stopped, what to do next, and the links or screenshot that explain it. When you return, search the evidence and choose which links to reopen.

Work often spans browser tabs, documentation and error screens. A bookmark preserves an address. ENGRAM also keeps the task and evidence that made it worth saving.

## Try the standalone demo

With Node.js 24 and npm 11, run these commands from the repository root.

```powershell
npm ci
npm run build
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort
```

Open `http://127.0.0.1:4173/` and follow the compact **Try the ENGRAM demo** guide. Search for `HTTP 401`, `connection refused`, `No module named pandas`, `TypeError`, or `confusion matrix` to inspect the five synthetic screenshots. Open **Focus Sessions** to replay the authentication and cookie investigation, or try **What happened before the database error?** in **Ask ENGRAM**.

The demo opens immediately with generated screenshots, precomputed OCR and keyword search. In the web app, choose **Enable on-device AI** to download MiniLM and add semantic retrieval. Choose **Try with your screenshot** to run English OCR in the browser, review the extracted text and save the workspace. Screenshots, notes and search queries stay in the browser. The hosted web app and extension work without the Python engine.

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
    Browser -->|"Local development only"| Proxy["Vite loopback proxy"]
    Proxy --> Engine["FastAPI + Uvicorn"]
    Engine --> DB["SQLite, screenshots and thumbnails"]
    Engine --> OCR["RapidOCR + ONNX Runtime"]
    Engine --> Model["MiniLM embeddings via Sentence Transformers"]
```

The frontend uses React, TypeScript, React Router, Vite and Tailwind CSS. The Manifest V3 extension reuses the browser UI. The optional Python engine runs RapidOCR and a CPU embedding model locally, and uses SQLite and local JPEG files for persistence.

## Local installation on Windows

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

The Vercel settings in `vercel.json` select Vite, install with `npm ci`, build with `npm run build`, and publish `dist/`. Use Node.js 24 for the build. Import the repository into Vercel only when deployment is approved. The hosted app uses hash routes such as `/#/focus?id=demo` and needs no server routes, Python instance, credentials or environment variables.

Run `npm run build` and `npm run build:extension` for build checks. With the development server running, use `npm test` for browser smoke tests. For actual browser OCR and MiniLM verification, see the [Phase 6 report](docs/PHASE6_REPORT.md).

## Limitations and future scope

- Screen sharing depends on the browser and OS. Focus Session recording and private replay require the Python engine. The standalone web app supports a single screenshot from the browser chooser and English OCR.
- OCR and visual change detection can miss small changes or merge words. Background timers and slow processing can reduce capture frequency. Focus capture uses single-flight processing and skips ticks while a frame is in progress.
- Ask ENGRAM interprets a limited set of query patterns. Its chronology describes saved records and its actions come from saved notes. It uses no generative model.
- Focus backups are one session per file and require local disk space for transfer and restore. Workspace JSON and Focus ZIP remain separate formats.
- Future work could evaluate retrieval on a larger consented corpus, broaden native browser coverage, and improve session summaries.
