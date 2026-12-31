# Where to work next

Start by trying to break the core loop on **real code**, not curated fixtures. Run these checks in a throwaway Git project with `engram run npm test`.

See [FEATURES.md](FEATURES.md) for what is already built and [portable-start.md](portable-start.md) for setup.

## 1. Real-world break-it checklist

Use a throwaway Git repository and run each scenario with `engram run npm test`:

| Try this | What should happen |
| --- | --- |
| Fail, fix, pass, confirm, then reintroduce the bug | The confirmed fix comes back |
| Cause a *different* error with the same type | No strong match |
| Pass by skipping or deleting the failing test | You can reject the candidate, and nothing is saved as a fix |
| Change unrelated files along with the fix | They're visible, so you don't credit the wrong change |
| Put a fake API key in the error output | It never appears in storage or exports |
| Repeat the bug after changing the runtime version | An outdated-fix warning appears once ENGRAM has recorded the difference |
| Stop the local app, then run a command | Your command still runs and returns its normal exit code |

### Fix order

If any scenario fails, fix failures strictly in this order:

1. **Leaked secrets** (storage, diagnostics, capsules, or `.engram/capsules/`)
2. **Broken commands** (altered output, swallowed exit codes, hangs, or crashes)
3. **Wrong matches** (false strong matches pointing to the wrong fix)
4. **Display issues** (layout, copy, graph polish)

## 2. Unassisted teammate test

After the break-it pass, **give ENGRAM to one teammate without explaining it**.

Watch where they hesitate — especially around **“candidate fix”** and the **confirm step**.

- Do they understand why a passing test is not automatically saved as a fix?
- Do they notice which files changed and uncheck unrelated edits?
- Do they know what rejecting a candidate does (and whether they can reconsider later)?

Improve that screen before adding any new features.

## 3. Additional concrete engineering tasks

These come directly from inspecting the current implementation. Split them into small, separate PRs:

| Area | Current gap | Next step |
| --- | --- | --- |
| **Candidate review UX** | `RunCard` (`src/components/ErrorDesk.tsx`) lists changed filenames only — no diff summary or test-count delta to help catch skipped or deleted tests. Rejection state is stored only in browser `localStorage` (`engram.rejected.<id>`), not in the local run record. | Show clearer evidence (e.g., short warning when test files were deleted/modified, pass/fail hint) and consider persisting reject status alongside the run record. |
| **Command history outside Vite dev** | The `/command-runs` feed currently runs as a Vite dev middleware (`vite.config.ts`). Production/preview builds and standalone desktop launches do not serve local command history. | Expose a read/delete endpoint from the local FastAPI engine (`backend/api.py`) with the same auth and size checks so `engram run` history works without the dev server. |
| **Secret detection depth** | Diagnostic extraction (`bin/engram.mjs`) uses an allowlist of known error names and `run-state.mjs` filters sensitive filenames, but `exportCapsule` / `hasSecret` uses heuristic regex checks and `diagnosticDigest` hashes normalized raw error text. | Test real token formats (AWS, GitHub, Slack, Stripe, JWT, DB URLs, bearer headers) against both CLI storage and capsule export; harden redaction before adding new importers. |
| **Stale-fix warnings** | Warnings currently compare against commits and Node versions seen in *later recorded runs*. If you switch Node versions or pull a new commit without running `engram run`, the pasted-error view cannot warn you. | Optionally read the active repo HEAD/runtime when the local engine is running, or clearly label when stale checks are based only on recorded history. |
| **Cross-platform verification** | `Start.sh`, `backend/api.py` portable `ROOT`, and platform markers in `backend/requirements.txt` are unverified on native macOS and Linux. | Run `bash Start.sh` and `node bin/engram.mjs run npm test` on Apple silicon macOS and x86-64 Linux; record results and fix any missing runtime library docs. |
| **Real-world benchmark corpus** | The current [fingerprint benchmark](fingerprint-benchmark.md) has 47 curated fixtures (13 generated Node exceptions + 34 authored examples). | Collect anonymized, real failing test outputs from multiple projects (including ambiguous and unrelated errors) and report false strong matches and abstentions honestly. |
| **Bundle size warning** | Vite production builds emit a non-blocking bundle-size warning. | Lazy-load heavy optional pages/workers (e.g., OCR, MiniLM, Debug Memory views) if startup speed regresses. |
