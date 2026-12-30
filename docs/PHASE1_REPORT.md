# ENGRAM — Phase 1 initialization report

Date: 30 December 2026 (IST). Scope: preserve and initialize the prototype without redesign, deployment, or background capture.

## Workspace inspection

Initially `D:\ENGRAM` contained `ENGRAM.zip` (6,194 bytes) and an extracted `ENGRAM/` folder. The archive contained six files: `README.md`, `Start.bat`, `app.js`, `index.html`, `manifest.json`, and `open.js`. Every extracted file matched its archive member byte for byte before changes. No additional prototypes, dependencies, databases, or Git repositories were present in the workspace.

The redundant `D:\ENGRAM\ENGRAM` nesting was removed by moving its six files to the workspace root. The ZIP remains locally as an ignored baseline. UI, styles, manifest, service worker, and launcher are preserved. The README was expanded; the app received a saved-data startup guard.

```text
D:\ENGRAM
├── .git/
├── .gitattributes
├── .gitignore
├── ENGRAM.zip              (local only; ignored)
├── README.md
├── Start.bat
├── app.js
├── index.html
├── manifest.json
├── open.js
├── docs/PHASE1_REPORT.md
└── tests/smoke.cjs
```

## Verified environment

| Tool | Observed version |
| --- | --- |
| Node.js | v24.13.1 |
| npm | 11.8.0 |
| Python | 3.12.10 |
| Git | 2.53.0.windows.1 |

No dependencies were installed. User-supplied hardware specifications were not independently verified or benchmarked.

## Working features and limitations

The web app renders three sample sessions, searches title/note/URL keywords, sorts sessions, saves context and deduplicated links, persists sessions across reloads, reviews links, reopens selected URLs, and deletes individual sessions. HTML task titles display as text. Unsafe schemes and embedded URL credentials are rejected.

Source also implements optional one-frame capture and extension tab selection. Real capture permissions and a loaded extension were not exercised in this phase.

Previously, malformed `localStorage` JSON could crash startup; invalid record shapes could crash rendering. Startup now validates the array, field types, HTTP(S) URLs, timestamps, and optional JPEG data URLs. On failure it warns, shows samples, and leaves storage unchanged. It also catches storage access failures. Saving a new session can replace unreadable data; the warning states this.

Known gaps:

- Context Resurrection currently consists of manual task notes and URL reopening. No full workspace/desktop reconstruction exists.
- No OCR, embeddings, semantic retrieval, AI assistant, or evidence reasoning.
- Timestamped cards exist; a full interactive timeline is planned.
- Data is unencrypted, quota-limited, and scoped to a browser origin. No sync, export/import, retention policy, exclusions, or bulk wipe UI.
- Popup policies may block multiple tabs. The automated test supplies a user gesture and verifies one selected tab; normal multi-popup behavior needs manual validation.
- The original launcher opens the browser before server readiness; a first-load refresh may be needed.
- No production hosting configuration, backend database, API service, or automatic activity capture exists.

## Local execution and tests

URL: **http://127.0.0.1:8765/index.html**. Served with `python -m http.server 8765 --bind 127.0.0.1`; HTTP GET returned **200**. Assets executed in an isolated installed Chrome headless profile.

`node --check app.js` and `node --check open.js` passed. `node tests/smoke.cjs` passed all **17 reported checks**:

1. Three sample sessions and correct web-mode indicator.
2. Multi-term keyword matching.
3. Search empty state.
4. Oldest-first ordering.
5. Review dialog and source links.
6. Required-field validation.
7. Unsafe schemes and embedded credentials rejected.
8. Save, duplicate removal, and HTML escaping.
9. Persistence across reload.
10. Only the selected local test URL reopened.
11. Deletion updates storage and the empty state.
12. Malformed JSON recovery preserves original storage.
13. Non-array JSON recovery preserves original storage.
14. Invalid record recovery preserves original storage.
15. Unsafe stored URL recovery preserves original storage.
16. Real isolated browser storage exhaustion leaves the save dialog open and reports failure.
17. No uncaught browser exceptions.

The passing run followed corrections to test harness string encoding and user-gesture simulation. The connected browser UI tool was unavailable; headless Chrome supplied functional validation. No visual or cross-browser certification is claimed.

Not tested: real capture, screenshot removal/cancellation, loaded-extension tab import/action, normal multi-popup policy, denied-storage browser settings, manual `Start.bat` interaction, and mobile layout. No screen capture was activated. Synthetic data remained in disposable browser profiles.

## Git and sensitive-data review

There was no local Git repository. Initialized `main`, configured `origin` as `https://github.com/Jatinnnit/ENGRAM.git`, inspected it with `git ls-remote --symref`, and fetched before changes. The remote advertised no branches or tags; fetch returned no history. No remote content was overwritten.

The initial local commit uses `feat: initialize ENGRAM digital memory prototype`. No push or deployment is part of this phase. No upstream branch is configured pending a future authorized push.

All original files were read and archive contents verified. Source, documentation, configuration, and synthetic tests were reviewed for secrets/private memory data before staging. No embedded API keys, environment secrets, real screenshots, personal sessions, or databases were identified. Samples contain public documentation links. `.gitignore` excludes the ZIP, dependencies, virtual environments, environment files, secret/key files, local databases, capture/memory directories, logs, caches, browser profiles, and build output. Future files still require review.

## Next steps

1. Manually test extension action/tab import, explicit capture consent, cancellation, snapshot removal, and popup behavior using public pages.
2. Agree on a narrow Context Resurrection judging scenario with a measurable outcome and supporting evidence.
3. Add privacy controls and a durable local data model before expanding capture or adding OCR and semantic retrieval.
4. Implement retrieval and evidence-backed reconstruction incrementally while preserving the library.
5. Prepare a reproducible judge demo and hosting plan. Push/deployment require a later instruction; neither was performed here.
