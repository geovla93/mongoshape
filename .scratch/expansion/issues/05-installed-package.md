# Verify the integrated package from public imports

Status: resolved
Type: task
Blocked by: 01, 02, 03, 04, infer-query-row/01, facet-joins/01

[Specification](../spec.md) · [Delivery map](../map.md)

Collect evidence from [reads](01-definitions-and-reads.md), [writes](02-writes.md), [pipelines](03-pipeline.md), [combined tests](04-combined-contracts.md), [row inference](../../infer-query-row/issues/01-export-query-row.md) and [facet composition](../../facet-joins/issues/01-preserve-summary.md).

Verify the existing application and all additions as one package using the [release instructions](../../../README.md#release-matrix). Publication is separate.

## Acceptance

- [x] Check the documented examples from public ESM imports. Include every existing operation family, the new helper and the composed report. Assert agreement with independent expected types and native output in both installed applications.
- [x] Run the repository checks, build and test suite, then verify one frozen tarball with `node test/release-matrix.mjs --all` in the configured release environment. Record the artifact identity, matrix ledger location, editor review and any failures or missing rows. Keep historical release evidence separate.
- [x] Review before/after compiler diagnostics on the same schemas, branch counts and compiler version, including queries that never join. Investigate new recursion failures or unexplained growth. Do not relax exactness to make the build pass.
- [x] Confirm no experimental fixtures, accidental runtime export, new driver copy or unintended public API. Leave publication and release approval to the maintainer.

## Answer

The strict installed consumer fixtures exercise `countDocuments`, `distinct`, `insertOne`, `insertMany`, both update methods, both delete methods, `InferQueryRow`, and a report composed from `$match`, `$group`, `$facet`, `$lookup`, and `$unwind`. They assert independently written expected types. The installed runtime example exercises both read methods, both insert methods, count and distinct, all four write methods, and the composed report. Its results are compared with literal expectations and native driver calls. `node test/release-matrix.mjs --all` runs these fixtures in both the fresh consumer and the pre-existing shop application.

Repository verification used pnpm 12.10.1 and TypeScript 5.9.3:

- `pnpm --config.verifyDepsBeforeRun=false check` — passed; the configuration flag lets pinned pnpm run from the worktree's required `node_modules` symlink.
- `pnpm --config.verifyDepsBeforeRun=false build` — passed.
- `pnpm --config.verifyDepsBeforeRun=false test` — 226 tests passed. This includes the installed editor completion probes in `test/lookup.test.mjs` and the final alias union regressions.
- `node test/release-matrix.mjs --all` — 36 of 36 rows passed, no skipped or missing rows. The ledger is [release-results.json](../release-results.json); it contains no MongoDB URI.
- Frozen artifact: [mongoshape.tgz](../mongoshape.tgz) (retained for the merger), SHA-256 `6c5708ce12c7f8c05062639ed6a5215396db4c747338b40e711b1d7a12a638e9`.

The compiler comparison used the same `run.mjs` fixture, schemas, branch counts and TypeScript 5.9.3. Baseline values are from `b97f126` and its archived review samples; current values are repeated runs in this worktree.

| Fixture | Baseline instantiations / time | Current instantiations / time |
| --- | ---: | ---: |
| 12 fields, 2 branches | 120,893 / 0.85, 0.86 s | 151,106 / 0.84, 0.84 s |
| 12 fields, 8 branches | 122,849 / 0.86, 0.87 s | 153,104 / 0.85, 0.84 s |
| 80 fields, 2 branches | 231,393 / 0.91, 0.90 s | 261,606 / 0.91, 0.96 s |
| 80 fields, 8 branches | 238,245 / 0.91, 0.92 s | 268,500 / 0.89, 0.97 s |

The no-join fixture has a consistent increase of 30,213–30,255 instantiations across widths and branch counts. That fixed increase comes from the cumulative package type surface since the archived baseline; it remains independent of width and branch count in these fixtures. It stays below one second in the repeated runs, with no recursion diagnostic. Separate repeated lookup samples used 155,697 / 162,159 / 274,901 / 300,539 instantiations for the four fixtures; facet samples used 151,267 / 153,895 / 260,135 / 267,659. Their check times ranged from 0.84 to 0.97 seconds. Exactness remained unchanged after the aggregate alias union controls.

The final diff only adds consumer type/runtime evidence and the local release ledger. It adds no runtime export, driver copy, experimental fixture, or public API. Publication and release approval remain with the maintainer.

## Comments

- 2026-12-28: The first local consumer compile identified corrections needed in the new expected result types; final public import checks passed without package source changes.
- 2026-12-28: Merged final aggregate alias fixes through `819e271`; check and build passed, and the full suite passed 226 tests.
- 2026-12-28: Probed all four disposable replica sets as writable primaries before the final matrix. All 36 installed-package rows passed from the one frozen tarball; no release failures or missing rows remain.
