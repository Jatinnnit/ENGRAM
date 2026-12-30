# ENGRAM Phase 4 completion audit

The audit used the original **ENGRAM Phase 4 — Focus Sessions, Intelligent Recall and Session Replay** brief recovered from the user’s original prompt attachment. Its baseline is `9f82132`, the final Phase 3 commit. Phase 4 delivers local Focus Sessions, a read-only standalone replay, and evidence-based Ask ENGRAM. Native chooser behavior still needs manual verification. Backpressure is implemented as a single processing slot with no waiting frame buffer.

## Implementation against the original brief

| Original requirement | Status | Evidence |
| --- | --- | --- |
| Consent, configuration and source selection | Implemented, synthetic test coverage | **Start Focus Session** opens a dialog for title, optional description, 5/15/30/60 minutes and 10/15/30-second intervals. The dialog describes local processing, sensitive content and pause behavior. **Start** calls native `getDisplayMedia` with a browser-tab preference and `audio: false`. The application creates a session only after sharing is granted and the stream is playable. Canceling consent leaves no recording. Start is disabled outside local mode or when OCR is unavailable. |
| Persistent controls and stop conditions | Implemented | An app-level indicator survives route changes and shows status, elapsed/remaining time, saved and skipped counts. Pause suspends capture while keeping the source open. Resume restarts checks. Stop opens review, and Discard asks for confirmation. Expiry, track termination, page exit and critical capture errors abort the pending request, stop all tracks and clear the interval. Session time continues while paused. After reload the session can be reviewed. Capture requires another Start. |
| Change detection and measurements | Implemented | The engine compares successive accepted frames at 192 × 108 in grayscale. It skips frames with mean pixel difference below 2 and fewer than 0.3% of pixels differing by more than 24. A duplicate exits before OCR. Review reports examined, skipped, retained, OCR milliseconds and JPEG bytes. The browser bounds the longest image side at 1,600 px. |
| Processing queue and backpressure | Partial | The browser admits one request at a time and skips checks while it is in flight. The engine allows one active session and one frame processor and returns 409 on overlapping frame submissions. A new session waits up to 30 seconds for old processing to drain. There is no queue of waiting screenshots or replay of ticks missed while busy. |
| Local storage, indexing and review | Implemented | SQLite records sessions and captures. OCR, detected errors, and MiniLM vectors are associated with their frame. Review allows deleting individual frames, setting a saved next action, and adding approved HTTP(S) links. Active and review captures are excluded from Ask ENGRAM. The active model’s vectors are applied when ready and rebuilt on startup when needed. The existing workspace schema, search and recovery continue to work. |
| Limits and deletion | Implemented for normal I/O, with explicit failure handling | The engine allows at most 360 retained frames and 256 MiB of full-size and thumbnail JPEGs per session and checks for 512 MiB of remaining disk headroom after accounting for the new files. Oversized or malformed images are rejected. Deleting a frame removes its database row and both JPEGs. Deleting a session cascades the capture rows and removes both JPEGs per capture. Startup removes unreferenced capture JPEGs left after an interrupted operation. |
| Session Replay | Implemented | Chronological horizontal filmstrip, timestamped screenshot viewer, previous/next controls, keyboard arrows, range seek, extracted text, error jumps, and OCR search were exercised in a browser. Thumbnails are requested lazily when practical and the viewer loads a single full-sized screenshot at a time. Focus evidence links select the matching frame in replay. No video is recorded or presented. |
| Ask ENGRAM | Implemented with bounded interpretation | Local mode uses the existing hybrid MiniLM search plus deterministic filtering for today, yesterday, last hour, recent Focus Session, errors, before/after, related workspaces and saved next actions. Cards show the timestamp and source excerpt and link to workspace review or replay. Saved next actions are labeled. Browser-only mode uses keyword matching over bundled or browser-saved evidence. |
| Deterministic session summary | Mostly implemented | Review shows actual elapsed time, counts, error jumps, frequent terms, the latest excerpt, approved URLs and an editable next action. Related workspaces use indexed relevance and/or shared URLs in the appropriate library. The summary shows the latest OCR excerpt and snippets for detected errors. It does not select separate excerpts for the most important non-error activity across earlier frames. |
| Judge demonstration | Implemented | **Authentication and cookies** replays five clearly labeled synthetic captures. The sequence covers sign-in documentation, HTTP 401, cookie configuration, SameSite settings and a saved next action. Static replay uses bundled JPEGs and precomputed OCR. Live local demo search embeds fixture text with MiniLM and also includes the five Phase 3 screenshots processed by RapidOCR when a fresh local demo library is seeded. |
| Verification and delivery | Implemented with a manual gate | Automated tests use disposable data and synthetic streams. Existing smoke, OCR and extension workflows were retained. The audit includes reproducible native chooser instructions, local Git history and a privacy review. |

### Partial and missing requirements

The implementation has no waiting frame queue or selection of relevant non-error excerpts across earlier captures for the session summary. The standalone demo passed with the current replay and evidence search. Native browser permissions, source-picker UI and a real five-minute wall-clock capture remain manual acceptance checks.

## Architecture changes

- `src/hooks/useFocus.ts` owns the stream, capture scheduling, one in-flight request and cleanup across route changes. `src/pages/Focus.tsx` provides setup, controls, review, replay and summary.
- `backend/focus.py` handles configuration and session state, comparison and deduplication, OCR and vector persistence, JPEGs/thumbnails, expiry and retention. It shares the existing SQLite connection, lock, RapidOCR reader and MiniLM provider with workspace memory.
- `backend/api.py` adds `/focus`, focused capture-image and lifecycle endpoints, and `POST /recall`. Existing loopback API checks still apply. The local Vite proxy passes through the image content type and disables caching. The production build uses a browser-only path.
- `src/pages/Ask.tsx` combines eligible saved records with ranked hits and deterministic query interpretation. It does not call a generative model. `backend/demo.py` generates the read-only replay assets and extracts their OCR, which is shipped in `src/services/demoFocus.json`.
- Phase 4 retains the graphite/orange design and the existing dependencies. `package.json`, `package-lock.json` and `backend/requirements.txt` have no changes from the Phase 3 baseline.

## Database schema

The engine creates the two tables and the index if absent in the existing `memory.sqlite3`. It does not rewrite the Phase 3 `memories` schema.

| Object | Fields and behavior |
| --- | --- |
| `sessions` | `id` (UUID primary key), `title`, `note`, `start`, `end` (epoch milliseconds), `duration` (configured minutes), `interval` (seconds), `next`, `urls` (JSON), `status` (`active`, `review`, `saved`), `examined`, `skipped`. Actual duration is derived from `end - start`. Expiry clamps the end to the configured deadline. Startup moves interrupted active sessions to review. |
| `captures` | `id` (UUID primary key), `session` (foreign key to `sessions.id`, cascade on delete), `time` (epoch milliseconds), `ocr`, `errors` (JSON), `ms` (OCR duration), `bytes` (both JPEGs), `vectors` (BLOB), `model` (index version). Screenshot references follow the filename convention `focus/<id>.jpg` and `focus/<id>-thumb.jpg`. |
| `captures_session` | SQLite index on `(session, time)` for ordered replay and per-session reads. |

## Ask ENGRAM results with live local retrieval

These are the actual demo-library cards, in display order, from a Chromium run connected to the Python engine with **Semantic ready** and Ask showing **Local semantic search**. The clock belongs to the test machine. The Phase 3 fixture timestamps are assigned when seeding the disposable database, so the order and the membership of **Today** can vary with the run time. Workspace cards opened review, and the replay cards linked to their saved frame IDs.

| Query | Actual returned results |
| --- | --- |
| What errors did I encounter today? | **Detected error evidence**. **Debug the login error** at 3:22 AM, HTTP 401 after refresh and missing cookie. **Authentication and cookies** at 3:21 AM, `GET /auth/callback` and `HTTP401Unauthorized` (frame `demo:1`). **Authentication failure** at 3:19 AM, HTTP 401 Unauthorized. **Python dependency** at 2:19 AM, `ModuleNotFoundError: No module named pandas`. **Database connection** at 1:19 AM, connection refused on localhost:5432. **React rendering** at 12:19 AM, TypeError reading properties of undefined. |
| What happened before the database error? | **Memory before the reference · reference shown second**. **React rendering** at 12:19 AM, TypeError at `ProductList.render`. **Database connection** at 1:19 AM, PostgreSQL connection refused on localhost:5432. The first card is the preceding record in the demo timeline. |
| Where was I having trouble signing in? | **Matching memories**. **Authentication failure** at 3:19 AM, sign-in to the developer portal returned HTTP 401 and reported a missing session cookie. **Debug the login error** at 3:22 AM, the callback returned 401 after refresh. **Authentication and cookies** at 3:20 AM, sign-in-flow documentation says to send the cookie with the callback (frame `demo:0`). |
| Which task should I resume? | **Saved next actions**. **Debug the login error** at 3:22 AM, “Check the cookie path and SameSite setting in DevTools.” **Authentication and cookies** at 3:21 AM, “Inspect the cookie on the callback in DevTools.” **Train a spam classifier** at 3:10 AM, “Review the decision threshold.” |
| How do I calibrate a lunar seismometer? | **Insufficient saved evidence for this question.** Zero cards. |

The connected personal-library scenario used a synthetic stream for actual local OCR. After deleting the first capture and retaining the remaining frame with **Review cookies** as the next action, the personal Ask query for a next task returned the retained personal session only.

## Standalone judge demonstration

From the project directory, run the build and serve its output. The preview server in this example serves the built files. It needs Node for hosting and works with the Python engine stopped. For static hosting, publish only the contents of `dist/` when authorized.

```powershell
npm run build
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort
```

1. Open `http://127.0.0.1:4173/` and keep **Demo mode** selected. Open **Focus Sessions**, then select **Replay session** on **Authentication and cookies**.
2. Step forward to the HTTP 401 frame. Drag the seek control to the SameSite screenshot. Search the replay for **configuration** and click the match to inspect the cookie screenshot and its OCR.
3. Open **Ask ENGRAM**. Ask **What happened before HTTP 401 in my last session?** and open the sign-in-flow evidence in replay. Also try the sign-in and next-action queries above.
4. Confirm that capture is disabled and the replay is labeled **Synthetic demo · Read-only · Precomputed OCR**. In standalone mode, Ask says **Keyword search**. Query interpretation runs against bundled evidence when a question is submitted. The OCR text and detected markers were generated ahead of time, and the demonstration uses no bundled embedding model or live Python inference.

The production preview passed with no listener on the Python engine port. Browser request monitoring confirmed the HTTP 401 screenshot loaded and found zero engine or other-origin HTTP requests during replay and Ask. The same five questions returned the following cards.

| Query | Actual standalone results |
| --- | --- |
| What errors did I encounter today? | **Detected error evidence**. **Debug the login error** at 3:25 AM reports HTTP 401 after refresh and a missing cookie. **Authentication and cookies** at 3:23 AM shows `GET /auth/callback` and `HTTP401Unauthorized` (frame `demo:1`). |
| What happened before the database error? | **Insufficient saved evidence for this question.** Zero cards. The standalone fixtures do not contain the Phase 3 PostgreSQL error screenshot. |
| Where was I having trouble signing in? | **Matching memories**. **Debug the login error** at 3:25 AM shows the failing callback and missing cookie. **Authentication and cookies** at 3:23 AM shows the sign-in-flow documentation and the requirement to send the session cookie (frame `demo:0`). |
| Which task should I resume? | **Saved next actions**. **Debug the login error** at 3:25 AM, “Check the cookie path and SameSite setting in DevTools.” **Authentication and cookies** at 3:24 AM, “Inspect the cookie on the callback in DevTools.” **Train a spam classifier** at 3:13 AM, “Review the decision threshold.” |
| How do I calibrate a lunar seismometer? | **Insufficient saved evidence for this question.** Zero cards. |

The standalone before/after checks used HTTP 401 as the reference. The previous capture was **Sign-in flow** and the next capture was **Cookie configuration**.

## Actual test results

- Backend command `.\backend\.venv\Scripts\python.exe -m unittest -v backend.test_engine backend.test_focus` with the cached model and `HF_HUB_OFFLINE=1` passed **15 tests in 28.267 seconds**. This covered actual RapidOCR and MiniLM indexing, duplicate skip, quota rejection before OCR, single-flight processing, expiry during OCR, stale-session recovery, session and screenshot deletion, startup orphan cleanup and demo/personal data isolation.
- The backend’s three-frame synthetic sample examined **3** frames, skipped **1** duplicate and stored **2**. The full-size JPEGs and thumbnails totaled **31,585 bytes**. The two retained OCR operations took **1,681 ms** and **1,045 ms**. The duplicate request took **19.1 ms**, including the local test request, decode and comparison. These are observations from one sample.
- TypeScript checking and both Vite builds passed. The production build contained the five generated full-size screenshots and five thumbnails, totaling **284,745 bytes**, plus the bundled application assets.
- The connected Focus browser suite passed, including consent cancellation, configured options, saved evidence links, personal-mode isolation, pause/resume across navigation, stop, discard, revocation, expiry, reload recovery and a simulated HTTP 507 that released sharing and opened review. The backend quota test separately produced a real 507 under a reduced test quota.
- The browser-only workspace, connected workspace and unpacked Manifest V3 extension smoke suites all passed. The extension imported and reopened a selected loopback tab. The workspace responsive checks passed at 360, 390, 768, 1366 and 1920 px. Replay checks passed at 390 and 1366 px in both connected and standalone modes.
- A fresh RapidOCR run reproduced the OCR text and detected error markers for all five demo frames. A fresh in-memory render byte-matched every committed JPEG and thumbnail. None contained EXIF.

To reproduce the logged Ask results on a connected development server, use a fresh disposable engine data directory and wait for **Semantic ready** before running the test.

```powershell
$env:ENGRAM_CONNECTED = '1'
$env:ENGRAM_FOCUS = '1'
$env:ENGRAM_AUDIT = '1'
npm test
```

To reproduce the backend-free check, stop the Python engine and keep the production preview running while you run the test.

```powershell
Remove-Item Env:ENGRAM_CONNECTED -ErrorAction SilentlyContinue
$env:ENGRAM_URL = 'http://127.0.0.1:4173'
$env:ENGRAM_STATIC = '1'
$env:ENGRAM_FOCUS = '1'
$env:ENGRAM_AUDIT = '1'
npm test
```

## Bugs found and fixed

- A frame that entered OCR before expiry could finish and be saved after expiry. The engine now checks the deadline again before persistence. Starting a new session can expire stale active records without requiring a prior list call.
- The session byte cap counted already stored thumbnails but omitted the new thumbnail. It now checks both new JPEGs before invoking OCR and accounts for their size in the free-disk reserve.
- Interrupted writes or deletes could leave UUID-named screenshot files without capture rows. Startup now reconciles those files against the capture table. A local reset holds the store lock while deleting focus sessions and workspace records.
- A misconfigured data directory under `public/` could place private captures in the static build input. Engine startup now rejects a data root under the public assets tree.
- The standalone sign-in question used wording the literal matcher missed. The matcher now recognizes ordinary sign-in and login variants, and the standalone chronological suggestion uses the available HTTP 401 fixture. The database-error query still falls back to insufficient evidence when the standalone library has no such record.
- Personal session summaries could look for related workspaces in the demo library if the header was in Demo mode. Personal summaries now resolve the links against personal workspaces. An empty focus session’s saved action links to its session summary.

## Known limitations

- The browser and OS determine which sharing sources appear and how the native sharing indicator behaves. Background timer throttling and slow OCR can reduce capture frequency. Pause keeps the source shared. In-flight work that already started can finish while paused. Some processing can continue on the server after the browser stops the source, but stopped sessions reject late writes.
- Downsampling can miss small or low-contrast changes and considers luminance only. OCR can merge words, as in `HTTP401Unauthorized`, and error detection uses a limited pattern list. The uncompressed source is never stored. No private or real screens were used to estimate accuracy.
- Storage limits are per session and based on JPEG sizes plus free space. They do not limit the cumulative size of the library, and the size counter excludes SQLite overhead. A locked or unwritable filesystem can prevent immediate screenshot removal. The next startup retries cleanup of unreferenced capture JPEGs. Data and approved URL notes are unencrypted.
- Ask uses a linear ranked scan plus deterministic filters. Its temporal lookups report chronology and do not infer causation. Suggested actions come from saved data. Static keyword mode has a smaller corpus and can legitimately return insufficient evidence for questions answered by the live demo. The workspace JSON export does not include Focus Sessions.
- This audit verifies a desktop Chromium and a 390 px mobile viewport in headless Chromium. It does not establish real screen-sharing support across browsers, operating systems or mobile devices.

## Manual browser screen-sharing acceptance

Use desktop Chrome or Edge on Windows with a disposable engine directory. First stop other ENGRAM development instances so the test uses its own engine and Vite process. From the repository root, create a harmless local fixture tab and launch ENGRAM.

```powershell
$env:ENGRAM_DATA = Join-Path $env:TEMP ('engram-native-test-' + [guid]::NewGuid())
$fixture = Join-Path $env:TEMP 'engram-native-share-fixture.html'
@'
<!doctype html>
<title>ENGRAM synthetic sharing fixture</title>
<style>body{font:36px Arial;margin:60px}</style>
<h1 id="evidence">HTTP 401 Unauthorized</h1>
<button onclick="document.getElementById('evidence').textContent='Cookie configuration — SameSite=Strict'">Show cookie settings</button>
<button onclick="document.getElementById('evidence').textContent='Database connection refused'">Show database error</button>
'@ | Set-Content -Encoding UTF8 -LiteralPath $fixture
Start-Process $fixture
powershell.exe -NoProfile -File .\Start.ps1
```

1. Open the fixture from the same browser as ENGRAM if Windows opened it in a different browser. Wait for **OCR available** and **Semantic ready**. In **Focus Sessions**, open **Start Focus Session**. Confirm the title, optional description, all duration and interval options and the local-processing disclosure. Cancel the setup dialog. Open it again, enter **Native browser audit**, select **5 minutes** and **10 seconds**, click **Start**, then cancel the native chooser. Expect no recording indicator and no session awaiting review for that attempt.
2. Start again with those settings. In the native chooser, select only **ENGRAM synthetic sharing fixture** from the tabs. Leave any audio option off. Confirm that the browser reports sharing and ENGRAM shows **Recording**, elapsed time, time left and a saved count. Wait for the first frame to save, then leave the tab unchanged for two capture intervals. Expect the skipped count to rise while the saved count stays at one.
3. Click **Pause** and navigate to **Timeline** in ENGRAM. In the shared fixture, click **Show cookie settings**. Return to the ENGRAM tab and wait at least one interval. Expect **Paused**, a running session clock and no new capture. Click **Resume** and wait for the changed screenshot to save. Click **Stop** and confirm that the browser sharing indicator disappears and review opens.
4. In review, confirm the HTTP 401 and cookie screenshots, markers and OCR. Click the HTTP 401 error marker. Use the previous/next buttons and range control. Focus the replay area outside inputs and press Left/Right. Search for **configuration** and click its match. Delete one capture, enter **Inspect the cookie path** as next action, add an approved URL if desired, and select **Retain session**. Switch to **Personal** in Ask and query **Which task should I resume?**. Follow the result back to replay.
5. Start fresh sessions to exercise the remaining native stop paths. In one, click the browser’s **Stop sharing** control and confirm review opens. In another, reload ENGRAM while sharing, return to **Focus Sessions**, and expect **Awaiting review** with no capture restart. In a five-minute session, let real time expire and confirm sharing stops and review opens. For each run, confirm the browser stops sharing. For a discard run, confirm **Discard session** removes the session without leaving it in review.
6. Delete the retained test session and any remaining drafts. Verify that they disappear from the list and that corresponding files disappear from the disposable data directory’s `focus` folder. Press Enter in the launcher terminal to stop the services. The automated 507 test is the safe way to exercise disk-limit failure without filling the disk.

## Git history and private-data review

The audit started on `main` at `9f82132` with Phase 4 changes in the working tree. The original brief called for logical local commits. This report records the previous history and the Phase 4 implementation commit. Nothing was pushed or deployed.

| Commit | Subject |
| --- | --- |
| `686a240` | feat: add local focus sessions, replay, and evidence recall |
| `9f82132` | feat: integrate local OCR search and workspace recovery |
| `ba28c9a` | feat: benchmark replaceable local embedding models |
| `3871551` | feat: add local SQLite memory engine with OCR and hybrid retrieval |
| `0459a6b` | feat: redesign ENGRAM dashboard and workspace recovery |
| `3f16366` | feat: initialize ENGRAM digital memory prototype |

The candidate Phase 4 code and assets were reviewed against the baseline, including untracked files. The only candidate images were the ten generated demo JPEGs. The scan found no credential candidates, embedded personal screenshots, SQLite payloads or personal home-directory paths in the changes. The live and standalone tests used disposable data and browser profiles. Databases, tokens, local screenshot directories, generated build outputs and test artifacts are excluded from the Git changes. The report contains synthetic evidence only.
