# ENGRAM Phase 3

## Local memory engine

The React dashboard retains its navigation and browser library. It uses a graphite and orange palette, and the recovery card shows the latest screenshot or saved links. Vite now starts without an open-path argument. The Windows launcher opens the root URL after the local services respond.

FastAPI and Uvicorn listen on loopback. Vite forwards engine requests only from the approved same-origin development page and adds the local API token server-side. The API checks the token, origin and host. Static builds and the extension keep the browser-only library. Existing browser sessions remain available until the user confirms migration. The import uses stable IDs for retries and clears the original browser snapshot only after SQLite accepts it.

SQLite stores UUIDs, activity timestamps, notes, next steps, links, tags, OCR text, index state and embeddings. The engine stores normalized screenshot files separately and deletes them with the associated records. The five OCR demo records form a separate read-only library. Browser-only demo records still work without Python.

The editor accepts single-frame capture, PNG/JPEG uploads, drops and clipboard image files. It checks image type, size and dimensions, then uses local RapidOCR for text extraction. Users can correct the OCR text, edit a suggested title, remove the image, retry OCR or save a screenshot without links. Recovery distinguishes saved notes and next actions from OCR and error-pattern matches, shows related memories and reopens approved URLs.

## Retrieval benchmark

The benchmark generated the same five synthetic screens, ran RapidOCR and applied the production hybrid ranking in separate Windows processes. It used four CPU inference threads, five warm runs per query and the model-specific settings in `backend/embeddings.py`. BGE uses its retrieval query prefix. The relevance judgment for each query was the associated fixture. Top-three hit rate measures whether that fixture appeared anywhere in the returned three. A non-target item is an extra result judged irrelevant to that case.

| Model | Top 1 | Top 3 | Extra non-target results in top 3 | Median warm query | Fixture indexing | Resident / peak working set |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| all-MiniLM-L6-v2 | 7/7 | 7/7 | 1 | 9.6 ms | 111.1 ms | 469 / 471 MiB |
| bge-base-en-v1.5 | 7/7 | 7/7 | 1 | 31.9 ms | 457.3 ms | 760 / 760 MiB |

Both processes reported a 123 MiB resident baseline after OCR fixture preparation and before embedding initialization. The working sets include Python, OCR, model and ranking. Warm query timings include embedding and retrieval, excluding browser debouncing and HTTP. OCR and file storage for the five fixtures together took 7.73 s (MiniLM run) and 7.39 s (BGE run).

| Query | Expected memory | MiniLM rank | BGE rank |
| --- | --- | ---: | ---: |
| Where was I having trouble signing in? | Authentication failure | 1 | 1 |
| Find the issue with connecting to my database. | Database connection | 1 | 1 |
| Where was Python unable to find a package? | Python dependency | 1 | 1 |
| Show me the classification evaluation I was studying. | Classification evaluation | 1 | 1 |
| What broke while my React component was rendering? | React rendering | 1 | 1 |
| ModuleNotFoundError | Python dependency | 1 | 1 |
| HTTP 401 | Authentication failure | 1 | 1 |

MiniLM also returned the authentication fixture for the database query. BGE also returned the classification fixture for the missing-module error name. Neither returned an item for the two unrelated queries about baking and airport trains.

**Default choice is MiniLM.** On this corpus both models had equal hit rates and the same number of extra results. BGE required about 3.3 times the warm query latency and 291 MiB more resident memory. These results cover a small synthetic library and cannot establish accuracy on personal data. The provider is independent of ranking, and SQLite rebuilds vectors when the model identifier changes. See the [MiniLM model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [BGE model card](https://huggingface.co/BAAI/bge-base-en-v1.5).

## Reproduce

```powershell
.\backend\.venv\Scripts\python.exe -m backend.benchmark minilm
.\backend\.venv\Scripts\python.exe -m backend.benchmark bge
```

The benchmark uses temporary SQLite stores and prints synthetic data only. Set `HF_HUB_OFFLINE=1` after caching models to verify offline execution. To select BGE for local use, stop the current engine, set `$env:ENGRAM_EMBEDDINGS='bge'` and start the launcher again. Use `minilm` to switch back.

## Verification and limits

- Installed Python 3.12 dependencies include FastAPI 0.128.0, Uvicorn 0.40.0, Pydantic 2.12.5, RapidOCR 1.4.4, ONNX Runtime 1.23.2, Pillow 12.1.1, NumPy 2.2.6, Sentence Transformers 5.1.2, Transformers 4.57.3 and PyTorch 2.8.0 CPU. SQLite ships with Python. All resolved Python versions are pinned in `backend/requirements.txt`, and `pip check` found no broken dependencies.
- All seven backend tests passed. Coverage includes malformed images and URLs, API request restrictions, OCR, embeddings, restart persistence, cleanup, keyword fallback, migration retries, model isolation and demo isolation.
- The 40 browser-only checks and 10 connected checks passed. The connected flow uploaded a PNG, extracted real OCR, edited the title, saved to SQLite, found the memory via natural-language search, reviewed the evidence, reopened a local tab and deleted the test record. It also verified explicit migration of a legacy browser record.
- The Windows launcher reached the application root after the health probes. TypeScript and both Vite builds passed. An earlier parallel browser run timed out. Sequential retests passed. The extension test initially clicked the new capture button through an old generic selector. With the tab-import button label, both Chromium extension checks passed.
- OCR captured all five fixture signals: HTTP 401, ModuleNotFoundError, refused database connection, TypeError and confusion matrix. It merged `import pandas` into `importpandas` and split one React heading across lines. Review remains part of the workflow.
- Individual OCR endpoint timings were 1.47–4.58 s, with a 1.64 s median. These are engine-side timings and exclude input decoding and browser transport.
- Browser screenshots at 1366×768 and 390×844 showed dark text on orange actions and the revised recovery card. Five viewport checks found no dashboard overflow.
- Local storage is unencrypted. Browser and engine libraries are different stores. When the engine is down, the browser library is usable and SQLite records become available when it reconnects.
- Search is a local linear scan over stored chunks. Large libraries and multilingual accuracy remain unmeasured. Screenshot previews are sent inline from localhost. Migration batches are limited to 500 records and 32 MiB of JSON. Large transfers can use smaller exports or batches.
- Real screen-sharing permissions, clipboard behavior across operating systems and Brave's toolbar action remain unverified. The browser capture regression uses a synthetic stream. Reported recovery opens URLs and does not reconstruct processes or application state.

See [README](../README.md) for launch and test commands.
