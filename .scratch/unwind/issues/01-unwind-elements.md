# Replace a top-level array with its elements

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Add the default typed stage to [aggregation](../../../src/collection/aggregate.ts). Retain source-branch independence and expose only legal next operations.

## Acceptance

- [x] The five paid fixtures produce four rows by default. Group for null once, sale twice and vip once. Exclude an open control. Compare native results and preserve array versus iterator row equality.
- [x] Unwind `addresses` stored as `address_list`. Assert `$address_list` then `address_list.postal_code`. Repeat after copying to `destinations`, using `destinations.postal_code`. Only the unwound branch offers child paths and drops array operators for that field.
- [x] Reject unsupported operands, an already unwound scalar and a missing alternative before I/O. Preserve correlated alternatives when choosing between two valid arrays. Test missing input, malformed scalar storage and a malformed returned postal code whose error path no longer has the old array index.
- [x] Verify sessions, early close, repeated consumption, original array shape and sibling branches.

## Answer

Added `AggregateQuery.unwind("$arrayField")` for a top-level array of scalar or embedded document elements. The stage maps the application field to its stored name, retains the outer field mapping and siblings, replaces the array with a required element field, and removes insert defaults. The inferred row preserves element choices and embedded child mappings; nullable elements remain nullable. Each consumed result is validated against that element contract, including legacy scalar source values emitted by MongoDB.

The public consumer and editor fixtures cover legal element paths, nested mapped children, copied aliases, array operator removal, and rejected scalar, dotted, index, broad string, nested-array and missing-alternative operands. Runtime coverage checks four paid occurrences (null once, sale twice and vip once), native result parity, array/iterator parity, repeated consumption, a preserved original branch, grouping, a custom stored `address_list` path, malformed returned postal codes, sessions, early iterator exit, and invalid inputs before driver calls.

Verification on 2026-12-28 with Node 26.15.1, pnpm 12.10.1 and the isolated MongoDB 8.0 replica set:

- `pnpm --config.verify-deps-before-run=false check` passed (lint, formatting, source types and consumer types in both module modes).
- `pnpm --config.verify-deps-before-run=false build` passed.
- `pnpm --config.verify-deps-before-run=false test` passed: 213 tests across 2 files, including installed-package and replica-set checks.

The shared release matrix remains part of final integrated package verification.

## Comments
- 2026-12-28: Implemented the default `$unwind` stage with top-level array type checking, application-to-stored path mapping, element-shape inference and final-row validation. Added runtime and consumer coverage for repeat occurrences, nullable elements, missing and malformed arrays, copied aliases, child paths, source-branch independence, sessions, early iterator exit, and invalid inputs before I/O. Merged integration tip `1f5461b` and checked both the independent expected row type and `InferQueryRow`.
