# ENGRAM features

The fastest way to understand ENGRAM is to break a test, repair it and bring the same bug back. No workspace entry is required. See [setup](portable-start.md) and [the validation plan](NEXT.md).

| Feature | Where to try it | What happens |
| --- | --- | --- |
| Desktop shortcuts | Desktop.bat or npm run desktop | Ctrl+Shift+E opens Quick Access. Ctrl+Shift+D looks up clipboard text on demand. Esc dismisses the popup. Quit from the tray. |
| Shared cases | Desktop and local dashboard | Review the same personal cases and command history. Revision checks prevent an older editor from overwriting a newer save. |
| Error lookup | Home | Paste an error. See the normalized fingerprint, previous failures, recorded fix and reason for the match. Ambiguous evidence gets a warning. |
| Command recording | `engram run npm test` | Runs the command from your project, forwards terminal output and exit status, and records failures locally even with the app closed. |
| Candidate review | Home → Personal | A later pass of the same command shows changed paths. Choose only the relevant files and confirm, or reject without creating a fix. Reconsider restores the choice in this browser. |
| Recurrence | Home → Personal | A newly recorded failure with the same diagnostic fingerprint in the same project can surface a confirmed case automatically. A later recorded runtime or commit difference triggers a warning. |
| Failure memory | Debug Memory | Add context or log failed, unverified and resolved attempts. Click a graph branch to isolate it. |
| Time Machine | Debug Memory or Focus replay | Compare two messages or captured OCR texts. Highlighted words identify differences, not causes. |
| Focus Sessions | Local app | Explicitly share a window or tab. Review similar errors during capture, then replay retained frames and inspect OCR evidence. |
| Memory Graph | Memory Graph | Drag a node to move linked nodes, click to zoom, follow neighbors, and press Escape to reset. Dense labels appear as space permits. |
| Memory Capsules | Debug Memory → Export capsule | Review and edit a copy, exclude attempts and preview JSON. Import requires confirmation. Screenshots, local references and diagnostic hashes stay out. |
| Team sharing | `engram share reviewed.json` | Writes a checked copy under `.engram/capsules/` for manual Git review. No automatic commits or uploads. |
| On-device search | Web app or local engine | Optional MiniLM retrieval and OCR complement the deterministic matcher. The browser can run error lookup without model downloads. |

## Evidence boundaries

The CLI records a limited Git snapshot and diagnostic summary. A saved fix identifies files the developer credited, not an executable patch. A passing command may have skipped tests. ENGRAM cannot independently establish causation.

Diagnostic hashes facilitate comparison but do not encrypt data. Filenames, repository names and manual text may be sensitive. Review every capsule. Local command history, browser cases and project capsules have separate lifecycles. Removing a history does not remove a confirmed case or a committed file.
