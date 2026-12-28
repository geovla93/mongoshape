# Execute named branches in one aggregate command

Status: open
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Separate stage construction from query consumption](01-branch-construction.md).

Expose facet on executable pipelines with separately inferred branch arrays and recursive validation. Use the [paid order fixture](../../../test/lookup.test.mjs#L5349-L5369).

## Acceptance

- [ ] For c1 paid 65 and 45, c2 paid 65 and c2 open 45, expect one report with `leaders: [{ customerId: "c1", total: 110 }]` and `summary: [{ _id: null, customers: 2, revenue: 175 }]`. Compare with a native facet and two independent reads on unchanged data. No paid orders yields one report with two empty arrays. An empty leader branch leaves the summary intact.
- [ ] Verify the prefix once, one parent command and session per consumption, callbacks once total, fresh cursors, repeated reads and early cleanup. Test a mapped branch before grouping and another projection after the facet.
- [ ] Probe completions, conditional shapes and rejected returns. Test invalid aliases, hidden keys, mutation, thrown callbacks and stale builders. A malformed `leaders.0.total` reports the outer index. Verify separate nested stored paths and success after dropping an invalid branch.
- [ ] Compare two and eight branches using `pnpm exec tsc -p tsconfig.consumer.json --extendedDiagnostics`. Record instantiations and check time with the same compiler and baseline. Keep array element types distinct without exposing terminal methods.

## Comments
