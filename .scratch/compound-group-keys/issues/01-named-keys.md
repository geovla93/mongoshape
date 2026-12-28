# Group by one or more named scalar values

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Extend the existing scalar and null [key resolution](../../../src/collection/aggregate.ts#L545-L614) to emit an embedded key with literal child names.

## Acceptance

- [x] Check the two-component example and a one-component required postal path. For c1 paid 65 and 45, c1 open 10 and c2 paid 65, expect totals 110, 10 and 65 with counts 2, 1 and 1. Compare sorted native results, the mapped input key, exact rows and empty input.
- [x] Test ObjectId, Date and literal components, repeated names at different levels, conditional key shapes and missing alternatives. Confirm the two existing postal rejections still fail for the right reason. Replace obsolete error wording describing scalar-only support.
- [x] Reject empty, reserved, computed, widened, malformed and inaccessible components before I/O. Verify safe own `__proto__` handling, order, symbols, getters and mutation after capture. Preserve scalar, nullable scalar and literal-null grouping.

## Answer

Implemented named group keys with required, non-nullable scalar references across every incoming alternative. Each component is mapped from its application path to its stored path, while the key's child name and BSON value remain unchanged. Added independent consumer type assertions and a public README example.


## Comments

- 2026-12-28: Resolved on `expansion/named`. Added flat named scalar key typing and runtime path mapping. Component paths must be required, non-nullable scalars on every input alternative. The emitted key fields retain literal component names and native BSON values.
- The consumer fixture checks exact `InferQueryRow` shapes against independent expected types for a required postal key, a finite union of key shapes, and ObjectId/Date components. It rejects widened references and the existing optional/nullable postal paths.
- The installed application test compares exact grouped results with a separately authored native aggregation using stored field names. It covers the two-component totals/counts, one-component keys, ObjectId and Date keys, empty input, own `__proto__`, empty/reserved/computed/inaccessible keys, accessors, symbols and mutation after capture.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verifyDepsBeforeRun=false check` — passed lint, format, package typecheck, and both consumer module-resolution checks (TypeScript 5.9.3).
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verifyDepsBeforeRun=false build` — passed.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verifyDepsBeforeRun=false test` — passed all 217 tests across 2 files on the isolated replica set.
- 2026-12-28: Claimed on `expansion/named`, based on `integration/expansion` at `128a012`. TDD seams: the public `aggregate().group(...)` construction boundary for TypeScript/runtime argument acceptance, and the public `toArray()` result boundary for the emitted native pipeline and validated query rows. These cover type legality and server behavior; editor completions will be checked separately.
