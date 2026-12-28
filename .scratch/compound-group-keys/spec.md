# Group by named scalar components

[Plan 015](../../plans/015-compound-group-keys.md) · P2 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

Group orders by customer and status in one pass, retain each component’s exact kind and use either component in later stages.

```ts
const byCustomer = db.shopOrders.aggregate().group({
  _id: { customer: "$customerId", state: "$status" },
  total: { $sum: "$amount" },
  orders: { $count: {} },
})
const paid = byCustomer.match({ "_id.state": "paid" })
  .sort({ "_id.customer": 1 })
  .project({ _id: 0, customerId: "$_id.customer", total: 1 })
```

## Contract

Allow one or more flat, named scalar references under `_id` in [group](https://www.mongodb.com/docs/manual/reference/operator/aggregation/group/). A single component still yields a document. Keep scalar and null keys unchanged. Each source and every embedded ancestor must be required and non-nullable on all incoming alternatives. Reject nested key objects, arrays, document references, implicit constants and computed values.

Use [output alias rules](../expansion/spec.md#rules-for-every-feature) for each component, reserving `_id` within the key. A root accumulator may share a component’s name. Resolve each operand against the unmodified input. Map `customerId` to `customer_id` and `status` to `order_state` while keeping the result fields `customer` and `state` literal. Preserve choices and BSON values. Never carry insert defaults or source stored names onto the new fields.

The resulting row has `_id: { customer: string, state: "open" | "paid" }`, `total: number` and `orders: number`. Sorting or grouping by the entire embedded document remains invalid. A whole-key copy retains its children. Treat `_id` specially for projection modes only at the root.

## Correction to plan 015

The [consumer](../../test/consumer/arguments.ts#L153-L165) uses an optional postal code. The [runtime definition](../../test/lookup.test.mjs#L5970-L5986) uses a nullable postal code. Both have an optional nullable parent. Keep both rejection cases. Add a separate positive fixture where the entire path is required and non-nullable.

## Implementation issues

- [01 · Group by one or more named scalar values](issues/01-named-keys.md)
- [02 · Project, filter, sort and regroup by key components](issues/02-use-key-components.md)
