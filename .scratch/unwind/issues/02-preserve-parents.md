# Keep parents with missing, null or empty arrays

Status: resolved
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Replace a top-level array with its elements](01-unwind-elements.md).

Add the preservation option with exact literal and dynamic-boolean inference. Document how callers can keep a parent with zero matches.

## Acceptance

- [x] Compare all five fixtures with the native command. Expect seven preserved rows and distinguish absent keys from explicit null. No input still gives no rows. A required empty array can leave the key absent.
- [x] Test independent container and element nullability, optional arrays, mapped embedded fields, literal false, true and a returned boolean. Check later match, projection and grouping use the resulting field shape.
- [x] Reject invalid options, accessors and hidden extra keys. Mutating a saved option after construction cannot change the command or validation. Verify empty array preservation using a stand-in for an empty join without depending on lookup.

## Answer

Added `AggregateQuery.unwind(path, { preserveNullAndEmptyArrays })`. Literal `true` and a dynamic boolean infer an optional element field, with nullability from either a nullable array container or nullable element. Literal `false` and omitted options retain the existing required element shape and command. Options are read once as own data properties, validated before driver work, and captured as a boolean when the branch is built.

Example:

```ts
const parents = db.orders.aggregate().unwind("$matches", {
  preserveNullAndEmptyArrays: true,
})
```

The focused fixture compares seven preserved rows to the native command, including both absent keys and explicit nulls. Coverage also includes no matching input, an empty required array standing in for an empty join, exact false/true/dynamic inference, independent container and element nullability, mapped embedded fields, later match/project/group operations, invalid and hidden options, accessors, and mutation after construction.

Verification on 2026-12-28 with Node 26.15.1, pnpm 12.10.1 and the isolated MongoDB 8.0 replica set:

- `pnpm --config.verify-deps-before-run=false check` passed (lint, formatting, source types and consumer types in both module modes).
- `pnpm --config.verify-deps-before-run=false build` passed.
- `pnpm --config.verify-deps-before-run=false test` passed: 216 tests across 2 files, including installed-package and replica-set checks, after merging the current `integration/expansion` tip.

## Comments

- 2026-12-28: Implemented preservation as an option on the existing typed unwind stage. Verified parity against native MongoDB output and recorded inferred row shapes independently through `InferQueryRow`.
- 2026-12-28: Merged integration tip `128a012`; reran check, build and the complete 216-test suite successfully.
- 2026-12-28: Claimed a post-review correction on `expansion/review` at `c77ee37`. Exact unwind options now reject a union if any member contains an extra key, and unwind distributes its row transition per complete alternative so unrelated fields stay correlated. Added invalid saved-options-union and independent expected row-union controls. `pnpm check`, `pnpm build`, and all 226 package tests passed.
