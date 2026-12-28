# Check reusable definitions, filters and read results

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Delivery map](../map.md)

Exercise the same mapped order definition from declaration through every existing read. See [field definitions](../../../src/index.ts), [read options](../../../src/collection/read-options.ts) and [filter checking](../../../src/collection/filter.ts). Fix discrepancies in shared checks where a case fails.

## Acceptance

- [ ] Bind the same definitions in two databases. Check schema key completions, duplicate names, an alternate root ID, a distinct application `_id`, literal choices, nullable parents, optional arrays with nullable elements and insert defaults. Verify the declaration snapshot survives later mutation.
- [ ] Use a saved equality filter checked with `satisfies Pick<Order, "status">`, a returned comparison and nested logical alternatives across find, findOne, count and distinct. Reject typos beside valid keys, wrong BSON, invalid choices, undefined field values and extra options. Verify zero driver work on invalid input.
- [ ] Check completions for filter paths, projection, sort and distinct. Omit stored-only names, array traversal and unsupported options. Test inline and returned conditional projections. Confirm selection affects both the returned keys and inferred type.
- [ ] Confirm full and projected rows, a null findOne, zero count and no distinct results. Compare mapped native commands, session, nullable leaf behavior and invalid-result errors. Preserve existing skip and limit behavior and sorted key order.

## Comments

- 2026-12-28: Added installed consumer type assertions for shared collection definitions, defaults, optional nullable-element arrays, nullable parents, the alternate root ID, and a distinct application `_id`; added editor completion checks and runtime coverage across database bindings.

## Answer

The public definitions and read APIs met the ticket contract in the reviewed baseline; no implementation discrepancy required a source change. Added regression coverage for cases that were not explicit in the existing fixtures:

- `test/consumer/release-types.ts` checks that the same definition binds in two databases, that insert defaults and optional/nullability survive type inference, and that projection of the application field `_id` retains the separate root `orderId`.
- `test/lookup.test.mjs` verifies application-name completions for filters, projections, sorts and distinct paths. Its replica-set case checks the actual mapped projection and sort command, find/findOne results, count and distinct when the root ID uses `orderId` and another field is named `_id`.
- `test/input-snapshots.test.mjs` verifies separate read results and mapped arguments for two bindings made from the same definition.
- Existing runtime tests continue to cover duplicate stored names, definition snapshots, invalid inputs before driver work, BSON decoding, nullable leaves, full and projected reads, null `findOne`, zero counts, empty distinct results and offset paging.

Verification on 2026-12-28 with the pinned pnpm toolchain and isolated replica set:

- `pnpm check` — passed (lint, formatting, package and both consumer module-resolution checks).
- `pnpm test` — passed, 2 test files and 211 tests; test prepack built the package and ran installed consumer checks.

The pnpm wrapper printed a dependency-install warning because this worktree reuses the checkout's `node_modules` symlink. It continued with the pinned installed tools, and each requested check and test command exited successfully.
