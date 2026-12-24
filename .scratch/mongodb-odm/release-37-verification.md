# Issue 37 frozen artifact verification

Status: **blocked** — the user review found a confusing diagnostic for a missing nested address condition. The matrix is green for this candidate, but issue 37 treats an unresolved editor clarity regression as a release blocker.

## Artifact and matrix

One packed `mongoshape@0.1.0` tarball was installed byte-for-byte in fresh and existing ESM consumer applications. Its SHA-256 is `41c34492e135aa6433d1e138d4f70d4e1399fee14230f5d07d58009ad601bef6`. The tarball is retained outside the repository for review and reruns.

The recorded matrix has **36 passed rows**:

- 16 consumer rows: TypeScript 5.9.3, 6.0.3, 7.0.2 and 7.1.2; NodeNext and bundler; MongoDB drivers 7.10.1 and 8.0.0. Each row compiled all consumer type fixtures with ES2022, Node types for Node 26, `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, and `skipLibCheck: false`. Both installed applications ran the paid-order example and ObjectId, Decimal128, Binary and UUID round trips through their own driver.
- 18 runtime rows: Node 22.24.0, 24.24.0 and 26.15.1; drivers 7.10.1 and 8.0.0; real writable replica sets on MongoDB Server 8.0.40, 8.3.18 and 9.0.9. The full runtime suite passed in each row (173 tests).
- 2 minimum rows: Node 22.24.0, TypeScript 5.9.2, Server 8.0.0, and drivers 7.6.0 and 8.0.0. The full suite passed in each row (173 tests).

The installed package reported the expected engine range `^22.24.0 || ^24.0.0 || ^26.0.0` and driver peer range `^7.6.0 || ^8.0.0`. Every existing-shop row verified the driver version and resolved installation path stayed unchanged after MongoShape was installed. The runner also recorded exact Node, TypeScript, Node types, driver, module and server versions in [the JSON ledger](release-37-results.json).

Two initial Node 22 / driver 7.10.1 runtime attempts could not connect because the provisioned 8.3.18 and 9.0.9 replica processes had exited. The replica sets were restarted and verified writable. The runner resumed only those two rows with the same tarball, kept the failed attempts in the ledger, and both reruns passed. No failed row was manually changed to passed.

## Editor review

Automated diagnostics and completion checks passed on all four compiler lines. The user manually reviewed TypeScript 5.9 and 7.1, found completion responsive, and accepted the other diagnostics. The user identified one issue: the missing parent condition for an update to `shipping.postalCode` produces a confusing missing-property diagnostic containing `__mongoshape_nested_update_guard__`.

That diagnostic is the remaining release blocker. Once it is corrected, the new tarball needs its own editor review and full matrix run. This ledger records the frozen candidate only; it does not claim that a corrected candidate has been verified.
