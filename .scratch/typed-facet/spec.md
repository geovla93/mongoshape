# Build a report with independent facets

[Plan 018](../../plans/018-typed-facet.md) · P3 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

A report ranks the highest-paying customer and summarizes all paying customers from the same input in one aggregate command.

```ts
const totals = db.shopOrders.aggregate({ session })
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })

const report = totals.facet({
  leaders: b => b.sort({ total: -1, _id: 1 }).limit(1)
    .project({ _id: 0, customerId: "$_id", total: 1 }),
  summary: b => b.group({
    _id: null, customers: { $count: {} }, revenue: { $sum: "$total" },
  }),
})
```

## Contract

- A nonempty record maps literal [output aliases](../expansion/spec.md#rules-for-every-feature) to synchronous callbacks. Each receives its own [restricted branch](../../docs/adr/0002-build-facet-branches-without-execution.md) with the same current fields and an empty stage list. Each must return a descendant with at least one stage. Run each callback once during construction. Reject a branch from another callback, invocation or parent, even with an identical shape.
- Initially allow only match, group, sort, skip, limit and project. Use the same typed arguments, field mapping and immutable stage behavior as the parent. Exclude consumption, session options, writes, nested facets, raw stages and other stage methods at every chain depth. The [composition follow-up](../facet-joins/spec.md) adds two methods separately.
- Emit the parent stages once. Each branch contains only its own stages. No branch cursor or independent session. Consuming the result executes a normal aggregate on the parent session. The source remains independently usable.
- A facet replaces all previous fields including the root ID. Each name holds a required mutable array of that branch’s final query rows, even after a limit of one. No input still yields one document with every array empty. A later projection can retain, rename or discard an array. There is no implicit outer `_id`.
- Document [MongoDB facet limits](https://www.mongodb.com/docs/manual/reference/operator/aggregation/facet/). Place selective indexed filters first when possible. Bound the arrays within each branch. The facet has a 100 MB limit without disk spill and a returned BSON document must fit 16 MiB. An outer limit cannot bound a branch. Keep separate queries for large or streaming results.

## Implementation issues

- [01 · Separate stage construction from query consumption](issues/01-branch-construction.md)
- [02 · Execute named branches in one aggregate command](issues/02-facet-reports.md)
