# ENGRAM

**Search your past. Recover your context. Resume your work.**

ENGRAM is a local digital memory application for Hackmas 2026. Save a task, the point where you stopped, a next step, links or a screenshot. **Context Resurrection** brings the evidence and related memories together so you can choose which tabs to reopen.

## Run on Windows

Install Python 3.12, Node.js 24 and npm 11. Double-click `Start.bat` or run:

```powershell
powershell.exe -NoProfile -File .\Start.ps1
```

The launcher creates `backend/.venv`, installs pinned CPU dependencies on first run and waits for the engine on port 8766 before opening [ENGRAM on localhost](http://127.0.0.1:8765/). First setup needs internet and several minutes for the Python packages and embedding weights. The model then loads from the local Hugging Face cache. Keep the launcher open and press Enter to stop services it started.

Open the sidebar to check **OCR available** and **Semantic ready**. Health can respond while models are still loading. Run `npm ci` and `npm run dev` for frontend development. The app uses browser-only mode when the local engine is unavailable. Production and extension builds use browser-only storage and never connect to the engine.

| Command | Result |
| --- | --- |
| `npm run dev` | Local development server on port 8765 |
| `npm run check` | TypeScript validation |
| `npm run build` | Type check and static web build in `dist/` |
| `npm run build:extension` | Manifest V3 build in `dist-extension/` |
| `npm test` | Browser checks against the running development server |
| `.\backend\.venv\Scripts\python.exe -m unittest -v backend.test_engine backend.test_focus` | SQLite, OCR, retrieval and focus capture tests |

Host the contents of `dist/` on a static HTTPS server. Assets use relative paths and routes use URL fragments such as `#/timeline`. The app bundles Inter locally.

## Judge walkthrough

For the standalone demo, serve `dist/`, open **Focus Sessions** and replay **Authentication and cookies**. Follow the HTTP 401 marker, search the replay for **configuration**, then use **Ask ENGRAM** to find evidence about the 401 and jump back to the screenshot. This uses bundled synthetic screenshots, precomputed OCR and browser keyword search. The [Phase 4 report](docs/PHASE4_REPORT.md) has exact standalone and native screen-sharing steps.

With the local engine running, follow this walkthrough to demonstrate live OCR and semantic retrieval.

1. In local mode, open **Demo mode** and wait for **Semantic ready**. The app adds five OCR-processed synthetic screenshots to the 12 bundled sample workspaces.
2. Search for **Where was I having trouble signing in?** and open **Authentication failure**. Inspect the original screenshot, the extracted HTTP 401 message and the saved documentation link. Choose **Resume workspace** to reopen the selected link.
3. Choose **Save workspace**. Upload, drop or paste a PNG or JPEG, or choose **Capture one frame** and approve the browser sharing prompt. Review the extracted text and title. The screenshot can be saved without a URL.
4. Search for text or a paraphrase from the screenshot in the personal library. The result identifies the type of match and shows a source excerpt.
5. In browser-only mode, use **login error** and **Debug the login error** to demonstrate keyword retrieval and a saved next action.
6. Open **Focus Sessions** and replay **Authentication and cookies**. Select the HTTP 401 marker and search for **configuration** to jump to the cookie settings. In **Ask ENGRAM**, try **What happened after HTTP 401 in my last session?** and follow the evidence link back to replay.

## Focus Sessions and Ask ENGRAM

With the local engine showing **OCR available**, open **Focus Sessions**, choose a duration and capture interval, and approve sharing in the browser. ENGRAM takes still screenshots, skips near-duplicates and extracts text locally. The recording controls stay visible as you navigate. **Pause** suspends captures while sharing stays open, and **Stop** releases the source and opens review.

Review screenshots, extracted text and error markers before retaining a session. You can delete individual captures, discard the session, or save it with a next action and resource links. The included synthetic replay also works in browser-only mode.

**Ask ENGRAM** returns evidence from saved workspaces and retained focus sessions in the selected library. Use the header switch to choose Demo or Personal. You can ask about a topic, errors, relative times or a saved next action. Results link to the workspace or the relevant capture. Browser-only mode uses keyword matching.

## Chrome and Brave extension

1. Run `npm run build:extension`.
2. Open `chrome://extensions` or `brave://extensions`, enable Developer mode and choose **Load unpacked**.
3. Select the built `dist-extension` directory. Click the ENGRAM extension action to open the library.
4. In **Save workspace**, choose **List tabs to choose from**. Select the pages you want, add a task and save. Rebuild and reload the extension after source changes.

The existing `tabs` permission allows reading the current window's tab titles and URLs on request and reopening selected links. The extension has a separate storage origin from localhost.

## Personal data

The engine stores SQLite records, screenshots and logs in `%LOCALAPPDATA%\ENGRAM`. Focus captures and their thumbnails live in the `focus` folder there. Set `ENGRAM_DATA` to an absolute directory outside the repository to change it. The browser-only library uses the `engram` key in localStorage. Preferences live under `engram.preferences`. Demo data stays separate from personal search and exports.

If browser records already exist, choose **Privacy → Move browser sessions to local engine**. Review the confirmation before proceeding. The import leaves the browser records in place until the engine acknowledges the batch. Export a backup first if you want to retain a separate copy. Older screenshots can be processed through **Edit workspace → Extract screenshot text**.

Capture creates one JPEG and stops the stream. Upload accepts PNG and JPEG up to 8 MiB, 16 megapixels and 8192 pixels per side. You can remove the preview before saving. Workspaces, snapshots and exports are unencrypted. Clearing browser site data removes browser records and preferences. Use Privacy in local mode to delete engine records.

**Privacy** provides a storage estimate, JSON import and export for workspaces, deletion and a full reset. The local reset also deletes focus sessions and their screenshots. Manage individual focus captures and sessions in **Focus Sessions**. Imports append records. Unreadable stored sessions pause writes until the issue is resolved. Back up the original `engram` value before using the reset.

## Validation

Start the dev server in one terminal and run `npm test` in another. The test uses a disposable headless Chrome or Edge profile, local test links and a synthetic canvas stream. Set `CHROME_PATH` to select a browser executable or `ENGRAM_URL` to test another local server. To check the extension, build it first, set `CHROME_PATH` to a Chromium binary that supports unpacked extensions and set `ENGRAM_EXTENSION=1` before running the same test.

With the launcher running and the sidebar showing **Semantic ready**, use `$env:ENGRAM_CONNECTED='1'; npm test` to run the connected upload, OCR, search and recovery test. The default smoke suite exercises browser-only behavior.

Run `$env:ENGRAM_FOCUS='1'; npm test` to check replay and Ask ENGRAM in the browser. Set `$env:ENGRAM_CONNECTED='1'` as well to exercise capture, pause, review and deletion using a synthetic screen stream. Launch the engine and Vite with `ENGRAM_DATA` pointing to the same disposable directory for connected tests.

## Project layout

- `src/App.tsx` and `src/main.tsx` handle navigation and library state.
- `src/pages/` and `src/components/` contain the dashboard, search, timeline, graph, privacy controls and workspace panels.
- `src/services/` handles persistence, validation, browser APIs and demo data.
- `backend/` contains the API, SQLite service, OCR and embedding providers, benchmark and pinned Python requirements.
- `src/utils/` and `src/types.ts` define shared memory operations and data shapes.
- `public/` contains the logo. `manifest.json` and `open.js` define the extension.
- `tests/smoke.cjs` exercises the browser workflows. `docs/` contains the phase reports.

The engine defaults to MiniLM. Both MiniLM and BGE ranked the expected fixture first for all seven benchmark queries, and MiniLM used less memory and query time. See the [Phase 3 report](docs/PHASE3_REPORT.md) for model settings, measured results and limitations.
