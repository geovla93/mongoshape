# Filter arrays by length, membership and element

[Plan 012](../../plans/012-array-filters.md) · P1 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

An order qualifies only if the same address supplies both requested values and the stored tags contain both labels with exactly two elements. The filter leaves the selected array intact.

```ts
const ready = {
  addresses: { $elemMatch: { country: "GR", postalCode: "10558" } },
  tags: { $all: ["sale", "vip"], $size: 2 },
} as const
const orders = db.shopOrders.find(ready)
```

## Filter contract

| Condition | Allowed input | Meaning |
| --- | --- | --- |
| [`$size`](https://www.mongodb.com/docs/manual/reference/operator/query/size/) | Any declared array. Integer 0 through 2,147,483,647 inclusive | Exactly that many elements, including duplicates and nulls. Check dynamic values before I/O. |
| [`$all`](https://www.mongodb.com/docs/manual/reference/operator/query/all/) | A nonempty dense list of non-null values of the declared scalar element kind | Every requested value is present. Repeated requests do not require multiple occurrences. Include a stored [array type check](https://www.mongodb.com/docs/manual/reference/operator/query/type/) so even a one-item request excludes malformed scalar storage. |
| [`$elemMatch`](https://www.mongodb.com/docs/manual/reference/operator/query/elemmatch/) | An array of embedded documents and a nonempty object of direct scalar conditions | One element satisfies every supplied field condition. Resolve child names in the element scope. No result narrowing or selection of the matching element. |

Inside an element allow direct equality, `$eq`, `$ne` and the existing ordered comparisons on orderable kinds. Null equality and inequality require nullable fields and keep the existing missing-value rules. No dots, indexing, nested objects or arrays as operands, logical keys, membership lists, presence operators, `$isNull`, outer references or expressions. Outer logical filters remain available.

Combine compatible operators conjunctively. Keep `$exists` and nullable-array `$isNull` on all eligible arrays, `$contains` on scalar arrays including null for a nullable element, and `$size` on either kind. Scalar `$contains` and embedded `$elemMatch` cannot apply to the same field. Preserve every condition when lowering operators. Reject incompatible combinations before I/O.

Use one filter contract for find, findOne, countDocuments, distinct’s filter, both update methods, both delete methods and pipeline match. Apply the current row’s mappings after projection. Element conditions cannot authorize changes under optional parents.

## Implementation issues

- [01 · Match an exact length and all requested values](issues/01-length-and-membership.md)
- [02 · Require one address to satisfy every condition](issues/02-element-conditions.md)
