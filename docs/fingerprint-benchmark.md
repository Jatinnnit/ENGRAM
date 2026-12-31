# Error recurrence benchmark

Run from the ENGRAM directory with Node 24.

    node --test tests/fingerprint.test.mjs tests/incidents.test.mjs

## Observed results

Node 24.11.0 on Windows ran all nine tests successfully. The labeled benchmark compared each query against the same 16 saved cases. A positive required exactly one strong result with the expected case ID. A negative required zero strong results. A caution counts as abstention because it leaves the cause unconfirmed.

| Query source | Queries | Correct strong matches | Correct abstentions | Wrong strong matches | Missed positives |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local Node exceptions | 13 | 7 | 6 | 0 | 0 |
| Authored examples | 34 | 13 | 21 | 0 | 0 |
| Total | 47 | 20 | 27 | 0 | 0 |

The test generates actual exception stacks in memory using JavaScript operations such as accessing a property on null, parsing malformed JSON, requesting a negative buffer size and decoding an invalid URI. Exception wording can vary across runtimes. Authored examples cover OCR spacing, route and method conflicts, missing modules, TypeScript diagnostics, SQL constraints, file paths and ports. A separate regression test checks nine generic CLI summaries against identical saved summaries, including an assertion label plus its code and an exit code without a diagnostic.

## Interpretation

These are regression fixtures used during development. The first run missed a TypeScript error when the compiler changed the line and column. The matcher now removes those coordinates. The sample is small and includes authored labels. Its scores cannot estimate accuracy on unseen projects.

The browser and CLI can use the same deterministic comparison text. It retains distinguishing words and codes while dropping selected timestamps, stack locations, request IDs and machine-specific directories. Treat this text as sensitive because it can contain identifiers and messages. Identical normalized messages can still have different root causes. A matching method and route with the same HTTP status may surface a candidate when the capture omits the cause. Verify the recorded steps before applying a fix.
