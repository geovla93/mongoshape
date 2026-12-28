# Unwind one array into occurrences

[Plan 014](../../plans/014-unwind.md) · P1 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

Count tag occurrences or work with an individual address while keeping the original pipeline available.

```ts
const base = db.shopOrders.aggregate().match({ status: "paid" })
const occurrences = base.unwind("$tags")
  .group({ _id: "$tags", occurrences: { $count: {} } })
const addresses = base.unwind("$addresses", { preserveNullAndEmptyArrays: true })
```

## Row transition

Use a `$` reference to a top-level array of scalars or embedded documents available on every current alternative. Retain the outer application and stored names, siblings and existing aliases. Replace the array with its element kind, choices and children. Ignore any element-level stored name in the outer position. Drop insert defaults. Reject dotted operands, indexes, arrays of arrays, scalar operands, broad strings and an index output option.

| Input | Default or literal false | Preserve true |
| --- | --- | --- |
| Missing | No row | One row without this key |
| Null array | No row | One row with null |
| Empty array | No row | One row without this key |
| [null] | One row with null | One row with null |
| ["sale", "sale", "vip"] | Three rows | Three rows |

Default output requires the key and permits null only for a nullable element. With preservation the key is optional even for a required array, and the value admits null if the array or its element permits it. Infer the wider shape for a dynamic boolean and validate according to the actual captured flag. Omitted options use the default. Reject explicit undefined flags, unknown options and non-booleans.

[MongoDB unwind](https://www.mongodb.com/docs/manual/reference/operator/aggregation/unwind/) can emit a malformed scalar source once. Validate the final row against the element contract. Repeated tags count repeatedly. A distinct order count requires a different report.

## Implementation issues

- [01 · Replace a top-level array with its elements](issues/01-unwind-elements.md)
- [02 · Keep parents with missing, null or empty arrays](issues/02-preserve-parents.md)
