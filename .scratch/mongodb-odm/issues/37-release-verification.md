# 37: Verify the release tarball

**What to build:** Give a release maintainer reproducible evidence for one npm tarball in a fresh application and an existing shop. Record every acceptance example, the expected behavior and the actual outcome. Any missing or failed check or unresolved editor regression blocks release.

**Blocked by:** 26 (Sort and page projected orders), 28 (Import ordered batches), 30 (Guard nested address changes), 31 (Delete one or many orders), 35 (Rank customers on independent branches), 36 (Adopt MongoShape on existing orders)

**Status:** resolved

- [x] Record the tarball identity, Node engine and driver peer ranges, exact component versions and results per combination. Install identical bytes in two isolated ESM applications outside the repository. Use only public imports from `mongoshape` and the application’s `mongodb`. Keep the existing shop’s driver unchanged and run its full suites.
- [x] In both applications compile at ES2022 with matching Node types explicitly included. Enable `strict`, `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. Disable `skipLibCheck`. Verify one shared driver and round trips of ObjectId, Decimal128, Binary and UUID without a separate BSON install. Compile and run the paid-order example and reject a discarded field. For every driver 8 combination, including the minimum run, install the tarball and driver together in the fresh application and repeat these checks.
- [x] Run the full type suite in all 16 combinations of TypeScript 5.9, 6.0, 7.0 and 7.1, NodeNext/NodeNext and ESNext/bundler, and drivers 7 and 8. Run each emitted paid-order example on a supported Node and server pair.
- [x] Run the full runtime suite against real replica sets in all 18 combinations of Node 22, 24 and 26, drivers 7 and 8, and Server 8.0, 8.3 and 9.0. Compile each with a supported configuration. Use the latest supported patches for both matrices. A shared run counts toward both only if both suites execute.
- [x] Add two end-to-end minimum runs on Node 22.24.0 with the earliest supported stable TypeScript 5.9 and Server 8.0 patches, first with driver 7.6.0 and then 8.0.0. Include installation, compilation, BSON and paid orders.
- [x] Assert exact keys, literals, optionality, nullability, complete alternatives and independent array and async row types. Prove the assertions reject `any` at every depth with controls for `total` and `shipping.postalCode`. Preserve known fields and reserve `unknown` for genuinely opaque values. Pair every narrow result with an invalid access and every rejected call with a valid counterpart.
- [x] Automate completions and diagnostic locations on all four compiler lines. Reject unrelated diagnostics. Record manual responsiveness and clarity reviews on 5.9 and 7.1 for inline, saved and function-returned calls, including grouping, renaming, copied fields, widened inputs and missing parent conditions.
- [x] Account for every agreed example from planning issue 14 and the release specification. Observe real commands, sessions, default invocations, cursor cleanup, stored data and zero driver calls on invalid inputs or defaults. Reserve controlled failures for hard-to-produce responses. Record remaining failures explicitly.

## Answer

All eight acceptance items passed for the frozen `mongoshape@0.1.0` candidate at `/private/tmp/mongoshape-37-reviewed.tgz`. Its SHA-256 is `efc904680ba682852df557ca663c40d397684d297bc236978492550749c4f838`. The same artifact passed 16 compiler and consumer combinations, 18 runtime combinations and two minimum-version runs. All runtime and minimum rows passed 173 tests.

Both isolated ESM applications compiled with ES2022 and the required strict settings. They shared one driver and round-tripped ObjectId, Decimal128, Binary and UUID without a separate BSON install. The paid-order example returned `{ _id: "c1", total: 110 }` and rejected a discarded field. The existing shop retained its driver. Issue 14 examples, including alternate field mapping, dynamic-empty writes, arrays, session transactions, cursor cleanup and unacknowledged writes, are indexed in [release-37-examples.md](../release-37-examples.md). The editor review is recorded in [release-37-editor-review.md](../release-37-editor-review.md).

Primary checkout verification passed `pnpm check`, `pnpm build`, and this full suite with 173 tests passed:

```sh
CI=true MONGOSHAPE_RELEASE_TARBALL=/private/tmp/mongoshape-37-reviewed.tgz MONGODB_URI=$MONGOSHAPE_MONGO_8_0_URI pnpm test
```

`git diff --check main..HEAD` passed. The results and exact matrix versions are in [release-37-results.json](../release-37-results.json). Release approval and publication remain separate maintainer decisions.
