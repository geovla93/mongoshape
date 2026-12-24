# Issue 37 frozen artifact verification

Status: **automated verification and corrected-candidate editor review complete**. The user found the earlier missing-parent diagnostic confusing. The corrected diagnostic now names the nested path and required parent condition, and the user reviewed TypeScript 5.9 and 7.1 without reporting a further regression. Release approval remains a maintainer decision; this record does not close issue 37.

## Artifact and matrix

The frozen `mongoshape@0.1.0` tarball is `/private/tmp/mongoshape-37-reviewed.tgz`, SHA-256 `efc904680ba682852df557ca663c40d397684d297bc236978492550749c4f838`. The full matrix installed these same bytes in isolated fresh and existing ESM consumer applications. The 36-row ledger is [release-37-results.json](release-37-results.json).

All 36 selected rows passed. The 16 consumer rows were rerun after strengthening the TS 7 native diagnostic adapter to retain its full message chain; all four compiler lines passed on the same tarball. No final matrix row failed. The earlier adapter-only run failed eight TS 7 rows because it inspected only the top line of the native diagnostic; the adapter was fixed and those rows passed on rerun. The results ledger contains the final passing consumer records and the original passing runtime and minimum records:

- **16 consumer rows:** TypeScript 5.9.3, 6.0.3, 7.0.2 and 7.1.2; NodeNext and bundler; MongoDB drivers 7.10.1 and 8.0.0. Each installed-consumer check compiled the type fixtures with ES2022, Node 26 types 26.6.12, `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, and `skipLibCheck: false`, then ran the paid-order example in both applications.
- **18 runtime rows:** Node 22.24.0, 24.24.0 and 26.15.1; drivers 7.10.1 and 8.0.0; replica sets on MongoDB Server 8.0.40, 8.3.18 and 9.0.9. Every full runtime suite passed 173 tests.
- **2 minimum rows:** Node 22.24.0, TypeScript 5.9.2, Server 8.0.0, and drivers 7.6.0 and 8.0.0. Both full runtime suites passed 173 tests, including installation, compilation, BSON and paid orders.

Each app reports the package engine range `^22.24.0 || ^24.0.0 || ^26.0.0` and driver peer range `^7.6.0 || ^8.0.0`. In every existing-shop row, the driver version and resolved installation path remained unchanged after installing MongoShape. The fresh app and the package resolved the same driver.

The final local checks passed: `pnpm check`, `pnpm build`, and the stock `pnpm test` with `MONGODB_URI=$MONGOSHAPE_MONGO_8_0_URI` (173 tests). A first stock-suite run exposed an incorrect zero-based expected diagnostic line after adding inline coverage; the expectation was corrected and the final full suite passed.

## Editor review

Automated diagnostics and completion checks passed on all four compiler lines. On the fixture, unguarded inline, saved and function-returned updates at lines 65, 67 and 69 each report the nested update path and required parent condition. The valid function-returned guard at lines 71–74 produces no diagnostic. The editor adapter checks diagnostic locations against the exact update key/value anchor and rejects unrelated diagnostics. See [release-37-editor-review.md](release-37-editor-review.md) for the prior user feedback and corrected-candidate review state.

In the earlier user review, completions felt responsive and the errors seemed fine apart from the confusing missing-parent diagnostic. The user reviewed the corrected project on TypeScript 5.9 and 7.1, said the editors felt responsive, and asked whether the TypeScript errors were expected. I explained that the nine reported diagnostics are deliberate invalid-call checks and that fixture lines 71–74 must be clean. No further regression was reported. This is not an explicit user endorsement of the diagnostic wording; the current automated check confirms it names `shipping.postalCode` and the required `shipping` condition without the internal marker or spurious missing-property request.

## Remaining limitation

The requested matrix, local checks and corrected-candidate editor review are recorded. The maintainer still owns release approval and tracker closure. This verification does not close issue 37 or the linked tracker work.
