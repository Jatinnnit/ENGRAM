# ENGRAM

**Search your past. Recover your context. Resume your work.**

ENGRAM is a privacy-first digital memory project for Hackmas 2026. Its flagship vision, **Context Resurrection**, is to help people find earlier digital activity, reconstruct interrupted tasks, and resume their working environment with supporting evidence.

The current **v0.1.0 prototype** is a working, dependency-free workspace memory library. It saves task notes and links locally and reopens selected pages. Intelligent activity reconstruction is planned; this prototype does not yet implement AI, OCR, or semantic search.

## Current capabilities

| Capability | Implemented behavior |
| --- | --- |
| Workspace sessions | Save a task title, stopping point / next-step note, and HTTP(S) links. Duplicate links are removed. |
| Search | Match every entered keyword across the title, note, and URLs; case-insensitive substring matching. |
| Memory library | Timestamped cards, newest/oldest ordering, personal library and three sample sessions. |
| Review and resume | Review source links and optional snapshot, select links, and reopen them as tabs. |
| Browser extension | Manifest V3 entry point; list current-window tabs on request and choose URLs to save. Implemented in source; loaded-extension mode is not yet tested. |
| Optional snapshot | Request screen-sharing consent, capture one JPEG frame, and stop stream tracks in `finally`. Remove the preview before saving if desired. Real capture is not yet tested. |
| Local persistence | Browser `localStorage`, individual deletion, save-failure warning, and startup recovery warning for unreadable saved data. |

## Planned features

- Consent-based activity capture with explicit controls, exclusions, and retention policies.
- OCR extraction and natural-language semantic memory search.
- An interactive activity timeline.
- Context Resurrection that reconstructs interrupted work beyond reopening URLs.
- An AI memory assistant with traceable supporting evidence.
- Stronger privacy controls, export/deletion workflows, and a reviewed storage design.
- A polished interactive web demo for hackathon judges. The current sample library provides a starting point; nothing has been deployed.

## Run locally on Windows

Prerequisites: Python 3 and a modern Chromium browser. Node is only needed for optional functional checks. There are **no npm packages to install** and no API keys to configure.

```powershell
Set-Location D:\ENGRAM
python -m http.server 8765 --bind 127.0.0.1
```

Open **http://127.0.0.1:8765/index.html**. Keep the terminal running; Ctrl+C stops the server. `Start.bat` also starts this server and opens the page; refresh if the browser opens before the server is ready. This is a loopback-only development server, not a production deployment. Do not expose it to the network.

Directly opening `index.html` may work, but localhost is recommended because storage and capture support differ for `file:` origins.

### Try the web prototype

1. Select **Sample data**, search for `login error`, and choose **Review & resume**.
2. Review the documentation links and open selected tabs. Browsers may block multiple popups; individual links remain available.
3. Choose **Save workspace**, enter a task, a next step, and one public URL per line. Saving requires a task and at least one valid URL without embedded credentials.
4. Save, search your personal sessions, reload to check persistence, and review the saved context.
5. Delete disposable sessions when finished.

Screen capture is optional and starts only after clicking **Capture one frame** and approving the browser's sharing chooser. Select only non-sensitive content. There is no background capture loop.

### Try the extension manually

1. Open `chrome://extensions` or `brave://extensions`.
2. Enable Developer mode, choose **Load unpacked**, and select the folder containing `manifest.json`.
3. Click ENGRAM's extension action to open the library.
4. Choose **Save workspace → List tabs to choose from**, select public pages, add a task and note, then save.
5. Review the session and reopen selected pages.

The extension requests `tabs` permission to list tab titles and URLs. It has no content scripts, host permissions, remote backend, or automatic capture process. Extension storage and localhost storage are separate origins.

## Privacy and limitations

- Sessions, URLs, notes, and screenshots live unencrypted in the browser profile. No application-managed encryption, authentication, sync, or server database exists.
- App code makes no analytics or cloud API requests. Opening a saved link contacts its destination normally.
- URLs can contain tokens in queries, paths, or fragments. Embedded username/password credentials are rejected, but users must still review saved URLs.
- Clearing site data removes sessions. Changing browser, profile, hostname, port, or switching extension/web mode creates a separate library.
- Screenshots consume limited local storage. The app reports failed saves; it has no automatic retention or disk storage.
- Unreadable saved data triggers a warning and sample data. Startup leaves storage unchanged. Saving a new session replaces unreadable data; inspect or back it up first if needed.
- Resume restores URLs only, not window layout, scroll position, form state, desktop apps, authentication, or unsaved edits.
- Search is keyword matching. Cards are not a full timeline. Sample timestamps regenerate relative to page load.
- Extension mode, real capture, normal multi-popup behavior, and other browsers require manual testing.

## Validation

With the localhost server running and Node 24 available:

```powershell
node --check app.js
node --check open.js
node tests/smoke.cjs
```

The dependency-free smoke script finds installed Chrome or Edge and launches a disposable headless profile. It tests the real web app with synthetic sessions and local URLs, including corrupt-data recovery and storage exhaustion. It does not capture the screen or use your browser profile. Set `CHROME_PATH` for another Chromium executable or `ENGRAM_URL` for another local server address.

See [the Phase 1 report](docs/PHASE1_REPORT.md) for the verified environment, results, known gaps, and next steps.

## Repository layout

```text
ENGRAM/
├── app.js                  # Session library and interactions
├── index.html              # Existing UI and styles
├── manifest.json           # Manifest V3 extension
├── open.js                 # Extension action service worker
├── Start.bat               # Windows localhost launcher
├── tests/smoke.cjs         # Dependency-free browser checks
├── docs/PHASE1_REPORT.md
├── .gitattributes
├── .gitignore
└── README.md
```

The original `ENGRAM.zip` is retained locally and ignored. Captures, private memory data, credentials, databases, dependencies, and build artifacts must remain outside version control. Review new fixtures and exports before staging.
