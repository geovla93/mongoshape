# Join and unwind inside a facet

[Report proposal](../../plans/README.md#how-the-proposed-stages-fit-together) · P3 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

A report can attach customer details to ranked totals and still calculate revenue exactly once per customer. This follow-up expands the facet allowlist only after [unwind](../unwind/spec.md), [equality joins](../typed-lookup/spec.md) and [facets](../typed-facet/spec.md) work independently.

```ts
const report = db.shopOrders.aggregate({ session })
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })
  .facet({
    leaders: b => b.sort({ total: -1, _id: 1 }).limit(10)
      .lookup({
        from: "shopCustomers", localField: "_id",
        foreignField: "code", as: "matches",
      })
      .unwind("$matches", { preserveNullAndEmptyArrays: true }),
    summary: b => b.group({
      _id: null, customers: { $count: {} }, revenue: { $sum: "$total" },
    }),
  })
```

## Acceptance scenario

Use c1 with two paid orders worth 65 and 45, c2 with one paid order worth 65 and an open control. Two distinct customer documents have code c1 and none has code c2. Maintain the same prefix before the facet. Order among matching foreign rows is unspecified.

| Detail branch | Leaders | Summary |
| --- | --- | --- |
| Join only | Two rows with array lengths 2 and 0 | Two customers, revenue 175 |
| Join and default unwind | Two c1 rows at 110 each | Two customers, revenue 175 |
| Join and preserving unwind | Two c1 rows at 110 each and one c2 row at 65 without `matches` | Two customers, revenue 175 |

A limit of one before the join chooses one customer, which can still produce two detail rows. The independent summary counts all paying customers. Never sum the expanded details to calculate this report’s revenue.

## Implementation issues

- [01 · Enrich the leaderboard without multiplying revenue](issues/01-preserve-summary.md)
