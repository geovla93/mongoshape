# Check stage availability and result inference across existing pipelines

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Delivery map](../map.md)

Apply the same current-row and method rules to the original six stages before reviewing their interaction with extensions. Reuse [aggregation](../../../src/collection/aggregate.ts) and the [editor runner](../../../test/release-editor.mjs).

## Acceptance

- [x] Run the paid-order pipeline inline, saved and from a factory. Verify `match`, `sort`, `skip` and `limit` preserve the row. Check `group` and `project` replace or remove fields exactly. Test alternative projections, mapped document copies, ID modes, independent accumulator choices and a wide projection.
- [x] Offer current paths and legal scalar references only. Verify unavailable source paths after grouping, sibling aliases inside a projection, mixed accumulator objects and invalid numeric stage arguments fail in both TS and JS where observable.
- [x] Assert identical array and iteration rows. Verify reusable branches, mutation after construction, stored command order and redacted errors with cursor cleanup. A discarded malformed value must not fail the final projection.
- [x] Extend existing editor probes to cover valid suggestions and unavailable fields at each transition. Keep diagnostics readable on the supplied key. Record baseline compiler diagnostics for later comparison.

## Comments

## Answer

The pipeline contract is covered across public type, editor and runtime seams. Added a saved/factory paid-order consumer type case with an independent exact row assertion and a rejected post-group source field. Added runtime saved and factory paths that verify the same mapped command sequence and array/iteration result. Editor probes now check legal grouped sort and projected match suggestions, while existing probes continue checking removed source fields. Existing focused tests cover projection alternatives and copies, ID inclusion modes, accumulators, wide projections, malformed discarded group keys, cleanup and invalid stage arguments. No production implementation change was needed.

Compiler baseline at pre-work `11e9030` (descendant of review baseline `8df749f`; also descendant of `b97f126`), pinned TypeScript 5.9.3: 76,041 types, 115,982 instantiations, 247,678 KB reported memory, 0.79 s check time. Root compiler metrics remain unchanged after the fixture additions (76,041 types, 115,982 instantiations, 247,595 KB, 0.91 s check time). Consumer baseline after the pipeline fixtures, using `pnpm exec tsc -p tsconfig.consumer.json --extendedDiagnostics`: 250,702 types, 1,135,399 instantiations, 641,989 KB memory, 4.80 s check time (5.15 s total). These are single-run reference numbers, not timing claims.

Verification: `pnpm check`, `pnpm build`, and `pnpm test` passed; the full test suite reports 217 tests passing. Consumer checks passed in NodeNext and bundler module modes. `test/release-editor.mjs` passed its TypeScript 5.9.3 probes as part of the installed application test. The requested worktree `node_modules` symlink causes pnpm's pre-script dependency verification to warn that the hoist path is not a real directory; each requested script nevertheless ran to completion using the linked pinned dependencies.

## Comments

- Implemented and verified on `expansion/pipeline`; no stage source change was necessary.
- 2026-12-28: Integrated the named-group editor key completion and made the saved/factory scalar-group result test deterministic by sorting on `_id` before strict row comparison. The captured native pipeline expectation includes the sort stage. `source /private/tmp/mongoshape-expansion-env.sh && pnpm check && pnpm build && pnpm test` passed; 217 tests passed across 2 files.
