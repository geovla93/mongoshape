# Average numeric values without changing counts

Status: resolved
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Report minimum and maximum values](01-extrema.md).

Add numeric and decimal means under the same accumulator constraints. Document what a validated result establishes about malformed source data.

## Acceptance

- [x] Paid amounts 65 and 45 yield mean 55 and count 2. Decimal128 inputs 1.25 and 2.75 yield a Decimal128 numerically equal to 2. Check exact types for decimal, optional decimal and a conditional number or decimal reference.
- [x] With stored 65 and string "45", the numeric mean is 65 and the count is 2. Inspect native extrema separately. Cover all nonnumeric, missing or null operands and empty input, with both nullable and required result validation.
- [x] Reject averaging dates, mixed operators, malformed alternatives and unrecognized fields. Reject returned numeric zero for decimal and an unexpected Long. Check both consumers, later match and regroup, existing counts and all existing sum restrictions.

## Answer

Implemented `$avg` for number and Decimal128 field references. The type derives the result kind from the operand and marks the result nullable when the operand or an ancestor can be missing or null. Runtime mapping resolves application paths against the incoming row, and retained values are validated against that captured result field. Existing `$sum` rules remain unchanged.

Public example:

```ts
const stats = db.shopOrders.aggregate().match({ status: "paid" }).group({
  _id: "$customerId",
  mean: { $avg: "$amount" },
  orders: { $count: {} },
})
```

Evidence:

- `pnpm check` and `pnpm build` passed with pinned pnpm 12.10.1. Consumer assertions passed in NodeNext and bundler modes, including exact `InferQueryRow` and independently written expected types, Decimal128 and optional Decimal128, numeric and Decimal128 alternatives, and invalid operand/operator alternatives.
- `pnpm test` passed: 214 tests across 2 files after integrating the current expansion tip. The installed application test compared mapped aggregation with independently authored native stages on stored names. Numeric values 65 and string `"45"` yielded mean 65 and count 2; Decimal128 values 1.25 and 2.75 yielded a Decimal128 `2.00`. It also covered missing, null and all-nonnumeric operands, empty input, repeat consumption, later match and regroup, malformed accumulator input, decimal zero, Long and unexpected null results.
- Existing sum and count restrictions remained covered by the full suite. The installed paid-orders consumer checks the average beside sum, extrema and count.
- The commands emitted pnpm's workspace-hoist warning because this worktree reused `node_modules` through the requested symlink; each script completed successfully using the pinned toolchain.

## Comments

- 2026-12-28: Claimed on branch `expansion/average`, based on `integration/expansion` at `1f5461b`.
- 2026-12-28: Resolved after pinned checks and the full replica-set suite passed. The test used the isolated expansion replica set and dropped its `group_average_orders` fixture in `finally`.
- 2026-12-28: Rechecked after merging `integration/expansion` at `86b3702`; `pnpm check`, `pnpm build` and `pnpm test` passed, with 214 tests across 2 files.
