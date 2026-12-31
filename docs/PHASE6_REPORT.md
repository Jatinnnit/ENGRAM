# ENGRAM Phase 6 browser intelligence

Phase 6 adds browser OCR, hybrid retrieval and personal IndexedDB storage to the Vite web application. The public demo remains immediately usable in keyword mode. The application starts loading MiniLM only after a visitor selects **Enable on-device AI**. OCR starts on the first screenshot operation. The feature branch is `feature/browser-intelligence`, based on `657ecdf`.

## Architecture

| Mode | Retrieval and OCR | Personal storage |
| --- | --- | --- |
| Local Python engine | Existing MiniLM and RapidOCR through the Vite loopback adapter | Existing SQLite and local image files |
| Browser intelligence | Quantized MiniLM feature extraction in a dedicated worker. English Tesseract OCR in its own worker | IndexedDB for workspace metadata, original image blobs, JPEG thumbnails, OCR and vectors |
| Lightweight browser | Keyword lookup, deterministic Ask and synthetic replay | IndexedDB on the standalone web app. The existing browser store remains available for the extension and older records |

Search, Ask and workspace recovery use an intelligence provider interface. Browser retrieval combines cosine similarity with textual matches and error-code boosts. It embeds overlapping sections of workspace text and uses attention-mask-aware mean pooling and L2 normalization from Transformers.js. Related workspaces use shared resources and similarity. Ask still interprets evidence, dates, chronology and saved actions with deterministic rules. Browser embeddings cover workspaces. The synthetic Focus replay remains available alongside them.

Workspace imports and legacy migration use a content fingerprint to skip duplicate records. Migration preserves the old browser snapshot until the database write and subsequent read succeed. Export keeps the existing workspace JSON format. Deletes remove image blobs and vectors with the record. An edit changes the record revision and marks vectors for regeneration. An obsolete model ID triggers regeneration the next time browser semantics runs. Reindexing commits only if the same workspace revision still exists.

## Models, files and licensing

- Transformers.js 4.4.0 runs `Xenova/all-MiniLM-L6-v2` at commit `751bff37182d3f1213fa05d7196b954e230abad9` using quantized ONNX weights and one WASM execution thread. Output vectors have 384 dimensions. The model repository declares Apache-2.0. The public model assets come from Hugging Face and are cached by revision. [ONNX model card](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9)
- ONNX Runtime Web 1.31.1 supplies the WASM runtime. Tesseract.js 6.0.1 and its English `4.0.0_best_int` language data run OCR. The build serves the tested worker scripts, WASM, language bundle and their license notices from the application origin. [ONNX Runtime license](https://github.com/microsoft/onnxruntime/blob/v1.31.1/LICENSE) · [Tesseract.js project](https://github.com/naptha/tesseract.js/tree/v6.0.1) · [Training-data license](https://github.com/tesseract-ocr/tessdata_best/blob/main/LICENSE)
- The quantized ONNX file is 22,972,370 bytes. The hosted WASM binary selected by the worker is 14,848,852 bytes approximately, before HTTP compression. The English training data is 2,952,873 bytes compressed, and the OCR core script is approximately 3.95 MB. The bundle contains no MiniLM weight file or Python model. The web build emits the WASM variants from dependencies as build artifacts.
- IndexedDB uses idb 8.0.3. The existing Python dependency files and model settings remain untouched.

## Benchmark

The benchmark uses a disposable Chromium profile on Windows and the five generated Phase 3 screenshots. It reads the real OCR results, saves screenshot-only workspaces, indexes each using the quantized model and searches the personal library. Search wall time includes the UI’s 250 ms debounce and test polling. OCR wall time includes file handling, worker setup, recognition and output polling. Embedding time is measured in the worker for the saved workspace’s text sections. Those timings measure a different path from the Python-only figures in the Phase 3 benchmark.

The seven requested queries ranked their expected records first. The two unrelated queries about sourdough and an airport train returned zero records. The English fixture text included the HTTP 401, local database port 5432, missing pandas module, React TypeError and confusion matrix. The fixture corpus is small. Phase 3 also scored 7/7 at top 1 and top 3 on its MiniLM evaluation. [Phase 3 benchmark](PHASE3_REPORT.md#retrieval-benchmark)

| Measurement | Observed result |
| --- | --- |
| MiniLM weights | 22,972,370 bytes |
| Model cache after initial run | 38,558,637 bytes across model, tokenizer, config and two runtime files |
| Initial model initialization | 7.170 s |
| Cached model initialization | 0.662 s after a reload with external asset requests blocked |
| OCR wall time | 1,112 ms median, 899–1,234 ms over five fixtures |
| Workspace embedding time | 41.5 ms median, 32.8–113.8 ms over five fixtures |
| Search wall time | 329 ms median, 325–344 ms over seven labeled queries |
| Browser storage estimate | 42,766,977 bytes across the origin, including the runtime, model and OCR caches |
| Top 1 and top 3 | 7/7 each |

The nested production preview passed actual model download and retry, keyword fallback, real OCR, screenshot-only saves, normalized stored vectors, search and Ask evidence, reload, cached OCR and MiniLM, demo isolation, legacy migration, duplicate import and both individual and full deletion. The test blocked external model downloads during the reload and retained the local static preview. The existing browser-only and extension smoke suites passed. The browser build and extension build passed. The production dependency audit reported zero vulnerabilities.

The final browser test also pasted an actual PNG for cached OCR, edited an existing workspace to add an approved loopback URL, and verified that **Resume workspace** opened that resource. Static demo navigation and synthetic Focus replay passed in the nested preview, including a direct hash-route reload, image loading, keyboard controls, error jumps and mobile layout checks. WASM and OCR worker responses returned the expected `application/wasm` and `text/javascript` MIME types.

## Manual verification

1. Run `npm ci` and `npm run build`. With Python stopped, start `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort --base /engram/`.
2. Open `http://127.0.0.1:4173/engram/` in a fresh Chromium profile. Search the synthetic demo and open Focus Replay before enabling AI. Select **Enable on-device AI** and watch the download and initialization states. Wait for **Semantic search · Ready**.
3. Select **Try with your screenshot**, then upload or paste a PNG or JPEG. Review the text and suggested title. Save the workspace, optionally with a next action and approved URL. Search for a paraphrase, open the workspace evidence and use **Resume workspace** when links are present.
4. Refresh, open the personal library and review the saved screenshot. Enable on-device AI again to load the cached weights on demand. Try the same search and check **Ask ENGRAM**. In Privacy, export the personal library, restore the export and check for duplicates. Delete one workspace and then clear personal records when using a disposable profile.
5. Load `/engram/#/focus?id=demo` and reload to check the relative assets and hash route. Verify desktop and 390 px layouts. Test native single-frame screen sharing with the browser chooser using the [Phase 4 manual acceptance procedure](PHASE4_REPORT.md#manual-browser-screen-sharing-acceptance).

To run the production benchmark:

```powershell
$env:ENGRAM_URL = 'http://127.0.0.1:4173/engram'
$env:ENGRAM_BROWSER_AI = '1'
npm test
```

Run the existing browser-only workspace suite against the development server. The extension still builds with `npm run build:extension` and can be loaded unpacked. Set `ENGRAM_EXTENSION=1` and point `CHROME_PATH` at a build of Chromium that supports unpacked extensions in headless mode for its smoke test.

## Privacy and limits

Queries, OCR text, images and vectors stay on the device. Remote asset requests use fixed public model paths. The app records no analytics or remote logs of personal data. Model and language caches are separate from the personal workspace store. **Privacy → Remove downloaded AI assets** clears the application’s model cache and the OCR language cache. Browser-managed HTTP caching follows browser policy. ENGRAM does not encrypt IndexedDB or workspace exports.

Full browser Focus recording and private replay were deferred. The Python implementation already owns its capture cadence, backpressure, expiry and recoverable screenshots. A browser port needs equivalent quota, consent and interruption checks. Browser OCR supports a single screenshot from the chooser or a supplied image. Synthetic replay works independently of the engine.

The browser benchmark uses desktop Chromium. It does not establish performance on slow mobile devices, all browsers or large personal libraries. Browser storage can be cleared or evicted. Native chooser behavior still needs manual acceptance.

The Python semantic suites could not start in this environment. Windows Application Control blocked the installed `regex._regex` binary during Sentence Transformers import. A direct API check with the existing engine passed actual RapidOCR, SQLite storage, keyword retrieval and demo isolation. No Python implementation was changed.
