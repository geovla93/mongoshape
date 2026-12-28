# Report extrema and averages

[Plan 013](../../plans/013-group-accumulators.md) · P1 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

A shop can report paid order ranges, the latest payment and the mean amount alongside the number of orders.

```ts
const stats = db.shopOrders.aggregate().match({ status: "paid" }).group({
  _id: "$customerId",
  low: { $min: "$amount" },
  high: { $max: "$amount" },
  latest: { $max: "$placedAt" },
  mean: { $avg: "$amount" },
  orders: { $count: {} },
})
```

## Contract

- [Minimum](https://www.mongodb.com/docs/manual/reference/operator/aggregation/min/) and [maximum](https://www.mongodb.com/docs/manual/reference/operator/aggregation/max/) accept number, Decimal128 or Date references. [Average](https://www.mongodb.com/docs/manual/reference/operator/aggregation/avg/) accepts number or Decimal128. Preserve the declared kind without coercion.
- One own operator per alias. Require a supported scalar path on every possible input row, using current application names. Reject constants, broad strings, arbitrary expressions and array paths. Resolve all references against the incoming row, including when a sibling alias has the same spelling.
- Every output alias is required. Add null to its value type if the operand or an ancestor is optional or nullable. For a required path through required non-null ancestors, an unexpected returned null fails validation. A group with no usable values can have a null result. Empty input yields no groups.
- Validate retained results against the actual captured alternative. Reject wrong kinds, including a plain zero for a decimal and an unpromoted BSON Long for a number. Later projection can drop a malformed result. Keep existing sum and count policies, including the stricter Decimal128 sum operand rule.
- Keep output aliases literal. A later stage can filter, sort or regroup on valid results. Check the same rules with [named group keys](../compound-group-keys/spec.md).

## Implementation issues

- [01 · Report minimum and maximum values](issues/01-extrema.md)
- [02 · Average numeric values without changing counts](issues/02-average.md)
