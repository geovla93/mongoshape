# Execute named branches in one aggregate command

Status: resolved
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Separate stage construction from query consumption](01-branch-construction.md).

Expose facet on executable pipelines with separately inferred branch arrays and recursive validation. Use the [paid order fixture](../../../test/lookup.test.mjs#L5349-L5369).

## Acceptance

- [x] For c1 paid 65 and 45, c2 paid 65 and c2 open 45, expect one report with `leaders: [{ customerId: "c1", total: 110 }]` and `summary: [{ _id: null, customers: 2, revenue: 175 }]`. Compare with a native facet and two independent reads on unchanged data. No paid orders yields one report with two empty arrays. An empty leader branch leaves the summary intact.
- [x] Verify the prefix once, one parent command and session per consumption, callbacks once total, fresh cursors, repeated reads and early cleanup. Test a mapped branch before grouping and another projection after the facet.
- [x] Probe completions, conditional shapes and rejected returns. Test invalid aliases, hidden keys, mutation, thrown callbacks and stale builders. A malformed `leaders.0.total` reports the outer index. Verify separate nested stored paths and success after dropping an invalid branch.
- [x] Compare two and eight branches using `pnpm exec tsc -p tsconfig.consumer.json --extendedDiagnostics`. Record instantiations and check time with the same compiler and baseline. Keep array element types distinct without exposing terminal methods.

## Answer

Added public `AggregateQuery.facet`, with callback-specific final row arrays, strict output aliases and runtime branch identity checks. Each callback runs once over the parent’s current mapped row and can only build stages; the parent emits its prefix and one `$facet` stage and retains its session. The source remains reusable and each consumption opens a fresh parent cursor. The temporary test-only branch factory/export was removed.

Public consumer types verify distinct branch rows, `InferQueryRow`, conditional branch outputs and a later projection. The installed editor probe confirms current branch fields and the six allowed methods while hiding `toArray`, `unwind` and nested `facet`. Runtime cases compare the c1/c2 report with MongoDB’s native facet and two independent reads, check no-input and empty-leader behavior, nested stored paths, repeated consumption, callback mutation, invalid and hidden aliases, thrown callbacks and stale builders. A malformed element reports `leaders.0.total` and row index 0. README documents facet output shape and server limits.

Verification on 2026-12-28 with Node 26.15.1, pnpm 12.10.1, TypeScript 5.9.3, MongoDB driver 8.0.0 and the isolated MongoDB 8.0 replica set:

- `pnpm check` — passed lint, format, package types and consumer types in NodeNext and bundler modes.
- `pnpm build` — passed.
- `pnpm test` — 223 tests passed across 2 files after merging the latest typed lookup changes. The suite also passed before that merge with 222 tests.
- The compiler harness copy is `/private/tmp/mongoshape-facet-bench.mjs`. On the 12-field sample, TypeScript 5.9.3 measured the pre-expansion no-facet comparator at 120,893 / 122,849 instantiations for 2 / 8 ordinary branches; the merged checkout’s no-facet control at 148,950 / 150,918; and facet branches at 149,130 / 151,764. Sequential check times were 0.85 / 0.89 s for the no-facet control and 0.86 / 0.86 s for facets. Facets add 180 instantiations at 2 branches and 846 at 8; check-time differences are within run noise. All fixtures compiled without diagnostics.

## Comments

- 2026-12-28: Claimed on `expansion/facet`, based on `integration/expansion` at `7568302`.
- 2026-12-28: Resolved after the public type, editor, replica-set and installed-package checks passed. Merged the latest typed lookup changes; facet callbacks still expose only the six agreed methods.

- 2026-12-28: Claimed on `expansion/facet`, based on `integration/expansion` at `7568302`.
