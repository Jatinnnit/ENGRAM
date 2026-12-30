# ENGRAM Phase 2

30 December 2026 · Hackmas 2026

The React application runs on [localhost](http://127.0.0.1:8765/). The Phase 1 baseline is available in Git at `3f16366`. The new application uses the same web origin and storage key.

## Product

- Home shows the latest task, stopping point, next action and links. It calculates the seven-day activity chart and counts from the selected library.
- Demo mode contains 12 synthetic workspaces across seven days. The login error example links HTTP 401 and cookie documentation. The header switches between demo and personal data.
- Search matches all entered keywords across saved text and URLs. It supports safe highlighting, date and domain filters, sorting and grid or list layouts.
- Timeline groups saved timestamps by local hour. Users can move between days, filter by domain and open workspace details.
- Workspace recovery supports editing, deletion, link copying, individual tab selection and reopening. A browser popup failure leaves direct links available. The extension lists eligible tabs on request.
- The graph connects workspaces to domains and shared URLs. Users can select nodes, inspect related records, pan, zoom and reset.
- Privacy provides estimated local usage, JSON export, validated import, individual deletion and a confirmed reset. Settings store a display name, default library view and reduced motion preference.

## Architecture

Vite builds the React and TypeScript application with relative asset paths. React Router uses hash routes. Tailwind utilities and custom CSS implement the responsive layout. Lucide supplies icons, Motion handles page transitions and the bundled Inter font runs locally. The custom SVG graph uses browser pointer events and keyboard selection.

The storage service reads the original `engram` array and accepts legacy records without a separate next step. It validates records and links before rendering or importing. Unreadable storage pauses writes and exposes the sample library. A change in another tab refreshes the local library. The browser service handles single-frame capture and opening links. The extension build copies the original action worker and Manifest V3 configuration with the existing tabs permission.

## Verification

Node 24.13.1 and npm 11.8.0 on Windows. The lockfile records the installed versions.

| Check | Result |
| --- | --- |
| TypeScript and production build | Passed through `npm run build` |
| Manifest V3 build | Passed through `npm run build:extension` |
| Local development server | HTTP 200 |
| Headless Chrome web checks | 39 passed |
| Headless Chromium extension checks | Tab import and selected tab reopening passed |

The adapted smoke suite covers the original search, sorting, validation, persistence, deletion, selected URL reopening, corrupt-storage and quota cases. It also covers demo evidence, editing, graph controls, mobile navigation, privacy import and reset, display preferences and blocked popups. The browser reported zero uncaught exceptions during the passing web run.

Dashboard overflow checks ran at 1366×768, 1920×1080, 768×1024, 390×844 and 360×740. Desktop and mobile screenshots were inspected at 1366×768 and 390×844. The mobile timeline also passed its width check.

Capture testing used a synthetic canvas stream to verify JPEG creation, track shutdown and snapshot removal. Cancellation and popup blocking were simulated. The extension check opened the built page directly using the worker URL. Two disposable test profiles remained in the system temporary directory after cleanup was blocked. They contained synthetic test data.

## Limitations

- Actual screen sharing permissions, the extension toolbar click, Brave, physical mobile devices and a full accessibility audit require further verification.
- Storage is unencrypted and quota limited. Each origin has its own library. JSON exports can contain personal URLs and screenshots. Imports append sessions and can duplicate existing records.
- Keyword retrieval and URL reopening define the current recovery scope. OCR, embeddings, AI assistance, background activity collection and desktop state restoration remain outside Phase 2.
- The graph uses a fixed radial layout. Large libraries can crowd labels. Browser policies can limit simultaneous tab opening.

See the [README](../README.md) for launch, build, extension loading and judge walkthrough instructions.
