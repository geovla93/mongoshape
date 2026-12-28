# Report minimum and maximum values

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Extend the [group contract and runtime dispatcher](../../../src/collection/aggregate.ts#L614-L714) with both extrema. Derive the new field from the resolved operand, preserving kind and relevant nullability.

## Acceptance

- [x] For paid orders 65 and 45 one day apart and a later open control, return low 45, high 65 and the later paid date. Compare independently written native stages on `total_amount` and `placed_at`. Verify date and decimal identity, repeated reads and the unchanged source branch.
- [x] Test required, optional, nullable and nested operands, no usable values, empty input and alternative references. Preserve the exact alias type when filtering, projecting and regrouping.
- [x] Reject invalid kinds, invalid arity, stale fields and extra keys before execution. Inject a wrong-kind extremum and unexpected null. Assert the error alias and row index only when retained. Keep the [misspelled accumulator](../../../test/lookup.test.mjs#L6538-L6540) invalid and update the supported-operator message.

## Answer

Implemented `$min` and `$max` for number, Decimal128 and Date field references. The dispatcher maps application paths to stored paths and builds a typed output field whose nullable flag follows optional and nullable leaves and parents. Accumulator input still requires exactly one supported operator. Result checks reuse the captured output shape, so retained values reject wrong kinds and unexpected nulls while later projections may discard malformed aliases.

Public example:

```ts
const stats = db.shopOrders.aggregate().match({ status: "paid" }).group({
  _id: "$customerId",
  low: { $min: "$amount" },
  high: { $max: "$amount" },
  latest: { $max: "$placedAt" },
})
```

Evidence:

- `pnpm check` and `pnpm build` passed with pinned pnpm 12.10.1. The source and consumer TypeScript checks covered NodeNext and bundler resolution; lint and formatting checks passed.
- `pnpm test` passed: 209 tests across 2 files, including installed application type checks and editor completions.
- The installed package's `paid-orders.ts` consumer names the grouped row with `InferQueryRow`, checks it against an independent expected type, and runs an ESM query whose numeric extrema and latest Date are asserted. The shape-changing `release-types.ts` consumer also checks `InferQueryRow` beside an independent `Awaited<ReturnType<toArray>>[number]` assertion after regrouping.
- The replica-set test compared the public query with separately authored native `$group` stages on `total_amount` and `placed_at`. It checked Decimal128 and Date instances, repeated consumption, the original paid source query, optional and nested no-value results, empty input, later filtering/projection/regrouping, and fake driver rows with a wrong kind and unexpected null.
- Consumer type probes covered number, Decimal128, Date, optional and nullable nested paths, valid and invalid reference unions, broad strings, wrong kinds, extra accumulator operators, and alias use after match, projection and regrouping.

The focused and full checks used MongoDB 8.0.40, driver 8.0.0, TypeScript 5.9.3, Node 24.21.0 and pnpm 12.10.1. No release matrix was run; this ticket's acceptance did not require it. `pnpm` emitted the workspace-hoist warning because this worktree reused `node_modules` through a symlink, then completed each requested script successfully.

## Comments

- 2026-12-28: Claimed on branch `expansion/extrema`, based on `integration/expansion` at `b97f126`.
- 2026-12-28: Resolved after the checks and evidence above. The integration database fixture used only this test's `group_extrema_orders` collection, which was dropped in `finally`.
