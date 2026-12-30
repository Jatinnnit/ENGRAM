# ENGRAM

**Search your past. Recover your context. Resume your work.**

ENGRAM is a local digital memory application for Hackmas 2026. Save a task, the point where you stopped, a next step and the pages you used. **Context Resurrection** brings that information together in a recovery panel so you can choose which tabs to reopen.

## Run on Windows

Use Node.js 24 and npm 11. From the project directory, run:

```powershell
npm ci
npm run dev
```

Open [ENGRAM on localhost](http://127.0.0.1:8765/). The Windows launcher `Start.bat` installs dependencies on first launch and starts Vite. Keep the terminal open during use. Press Ctrl+C to stop the server. Use the same hostname and port as Phase 1 to access existing web sessions.

| Command | Result |
| --- | --- |
| `npm run dev` | Local development server on port 8765 |
| `npm run check` | TypeScript validation |
| `npm run build` | Type check and static web build in `dist/` |
| `npm run build:extension` | Manifest V3 build in `dist-extension/` |
| `npm test` | Browser checks against the running development server |

Host the contents of `dist/` on a static HTTPS server. Assets use relative paths and routes use URL fragments such as `#/timeline`. The app bundles Inter locally.

## Judge walkthrough

1. Open **Demo mode** using the library switch in the header. A fresh installation starts with 12 sample workspaces.
2. Search for **login error** on Home or press Ctrl+K. Select **Debug the login error**.
3. Read the saved HTTP 401 context and the next action for checking cookie configuration.
4. Review the three MDN links, deselect any you want to skip and choose **Open selected tabs**. If the browser blocks popups, use the individual links.
5. Explore **Timeline** and **Memory Graph** to see when sessions were saved and which sites or resources they share.
6. Switch to **Personal** or use **Save workspace** to save your own task. Saving from Demo mode opens the personal library.

## Chrome and Brave extension

1. Run `npm run build:extension`.
2. Open `chrome://extensions` or `brave://extensions`, enable Developer mode and choose **Load unpacked**.
3. Select the built `dist-extension` directory. Click the ENGRAM extension action to open the library.
4. In **Save workspace**, choose **List tabs to choose from**. Select the pages you want, add a task and save. Rebuild and reload the extension after source changes.

The existing `tabs` permission allows reading the current window's tab titles and URLs on request and reopening selected links. The extension has a separate storage origin from localhost.

## Personal data

The `engram` key holds personal workspaces in browser localStorage. Older records can omit the next step. Preferences live under `engram.preferences`. Demo data comes from bundled examples and stays separate from exports. Search runs locally across titles, notes, next steps and URLs.

Choose **Capture one frame** to request screen sharing. The app captures one JPEG and stops the stream. You can remove the preview before saving. Check links for private tokens and avoid sensitive content. Notes, snapshots and exports are unencrypted. Browser storage quotas vary and clearing site data removes the library.

**Privacy** provides a storage estimate, JSON export, validated import with confirmation, deletion and a full reset. Imports append records. Unreadable stored sessions pause writes until the issue is resolved. Back up the original `engram` value before using the reset.

## Validation

Start the dev server in one terminal and run `npm test` in another. The test uses a disposable headless Chrome or Edge profile, local test links and a synthetic canvas stream. Set `CHROME_PATH` to select a browser executable or `ENGRAM_URL` to test another local server. To check the extension, build it first, set `CHROME_PATH` to a Chromium binary that supports unpacked extensions and set `ENGRAM_EXTENSION=1` before running the same test.

## Project layout

- `src/App.tsx` and `src/main.tsx` handle navigation and library state.
- `src/pages/` and `src/components/` contain the dashboard, search, timeline, graph, privacy controls and workspace panels.
- `src/services/` handles persistence, validation, browser APIs and demo data.
- `src/utils/` and `src/types.ts` define shared memory operations and data shapes.
- `public/` contains the logo. `manifest.json` and `open.js` define the extension.
- `tests/smoke.cjs` exercises the browser workflows. `docs/` contains the phase reports.

Phase 2 supports keyword retrieval and URL restoration. Semantic search, OCR, a memory assistant and restoration of desktop application state remain future work. See the [Phase 2 report](docs/PHASE2_REPORT.md) for verification and limitations.
