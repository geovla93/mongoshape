# What is the smallest useful typed aggregation pipeline?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 04, 06
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which stages and expressions will the first release type, and what does each accept and emit?

Start with paid orders grouped by customer, followed by a condition on the computed total. Decide what to promise for the group key, totals, aliases, optional and nullable fields and unsupported expressions. Identify when a stage must reject an input or widen its output to stay truthful about the database result.

Consider a missing customer ID and a sum that exceeds the range the driver decodes to a JavaScript number. Which assumptions about stored values and driver settings would justify a narrower output?

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [What does MongoDB return for paid orders grouped by customer?](04-aggregation-semantics.md)
- [How do insert and read documents differ?](06-document-shapes.md)

## Answer

Support six repeatable stages. Start with the full read shape of the bound collection. Each stage reads only the fields its predecessor emitted. An empty pipeline behaves like a full read.

### Paid orders by customer

Use the orders from [How should developers declare a collection?](08-collection-definition.md). The examples describe operations on application fields. [How should a pipeline expose fields after each stage?](13-pipeline-api.md) shows the TypeScript method chain.

| Stage | Operation | Inferred output per row |
| --- | --- | --- |
| `$match` | Keep orders with `status` equal to `"paid"` | Full order, including `status: "open" \| "paid"` |
| `$group` | Group by `customerId` and sum `amount` as `total` | `{ _id: string, total: number }` |
| `$match` | Keep groups with `total >= 100` | `{ _id: string, total: number }` |

Two paid orders for `"c1"` with amounts `65` and `45` yield `{ _id: "c1", total: 110 }`. The caller gets `{ _id: string, total: number }[]` from `toArray()` or the same row type during async iteration, without supplying a result type. Referencing `status`, `customerId` or `amount` immediately after grouping fails to compile. The group's `_id` holds the customer ID. The original order ID is gone.

To rank the top ten, continue with descending `total`, then ascending `_id` to break ties, and limit to ten. A final projection that copies `_id` to `customerId`, keeps `total` and excludes `_id` produces `{ customerId: string, total: number }`. A subsequent sort can use `customerId`. It cannot use `_id`.

### Filters, ordering and paging

These four stages preserve the input shape. Follow [Which read and write operations belong in the first release?](09-operation-coverage.md) on the fields currently available.

- [`$match`](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/match/) accepts the read filters. Matching a value or checking presence never narrows the inferred type.
- [`$sort`](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/sort/) takes one to 32 distinct scalar field paths in caller order, each ascending or descending. Sorting by a field before projecting it away works. Sorting by it afterward fails.
- [`$skip`](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/skip/) takes a nonnegative safe integer. Zero leaves all rows in place. [`$limit`](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/limit/) takes a positive safe integer. Both preserve the current order. Neither requires a sort. For predictable pages, sort explicitly with a unique tie-breaker. MongoShape adds none.

### Group keys and accumulators

[`$group`](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/group/) emits one document per group, in unspecified order. It contains a required `_id` and zero or more named accumulator results. With [no incoming documents](https://www.mongodb.com/docs/manual/reference/operator/aggregation/first/#missing-values), there are no groups, even for a grand total.

| Input | Inferred group key |
| --- | --- |
| One required, non-null scalar path with required, non-null parents | Its value type, including literal choices and BSON types |
| One scalar path where the field or a parent is optional or nullable | The present value type plus `null`. A missing value and an explicit null share a group. For `shipping.postalCode`, infer `_id: string \| null`. |
| Literal `null` | `_id: null` for one group over all incoming rows |

Reject grouping by a whole object, an array, a compound key or a computed expression. A second group can use the first group's key or totals. For example, group by `null` and sum the surviving `total` values to get the grand total for customers who passed the threshold.

| Accumulator | Accepted input | Required output |
| --- | --- | --- |
| [`$sum`](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/sum/) | A `number` field path, including an optional or nullable field or parent | `number`. Missing and null values contribute nothing. A nonempty group with no numeric amounts gets `0`. |
| `$sum` | A `Decimal128` field path with the field and all parents required and non-null | `Decimal128`. Reject paths that could legitimately yield only missing or null values because the resulting zero would be a JavaScript number. |
| [`$count`](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/count-accumulator/) within a group | No argument | `number`. Count every incoming row in that group, including rows whose amount did not contribute to the sum. |

Reject sums of other types, including strings and arrays. The count accumulator and a standalone count stage are distinct. Only the accumulator is supported.

### Projections and output aliases

[`$project`](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/project/) accepts a nonempty inclusion or exclusion projection using the read rules, including nested selections. Keep the current ID by default if present. Only the ID can differ from the projection mode. Dropping an ID removes it from later stages until a group constructs a new key.

An inclusion projection may also copy any available field path to a top-level output alias. Keep the source too only if selected or included by default. Preserve the field's current shape, including prior selections, element types, optionality and nullability. An absent leaf or an absent or null parent omits the copy. A present null leaf stays null.

- Copying `shipping` to `destination` gives `destination: { postalCode: string } | null`. Later stages can use `destination.postalCode`.
- Copying `shipping.postalCode` to `postal` gives `postal?: string`. Grouping directly by that path instead would produce a required key that can be null.
- Copy an array as a whole. Paths stop at arrays, including after a copy.

Use distinct top-level aliases for copies and accumulators. Reject an empty name, a dot, a leading `$`, a null character, the reserved name `_id`, and duplicate or overlapping output paths. An alias can reuse a discarded name. All expressions read the incoming row, so a sibling expression cannot consume a newly defined alias. If an input field already has that name, a reference reads the input value.

Preserve finite alternatives as a union. A following stage must work for every alternative. For example, projecting either only `_id` or only `total` yields `{ _id: string } | { total: number }`. Sorting by `total` then fails to compile. A declared optional field remains available on its branch. Validate the branch actually selected.

### What a successful result proves

Apply [When should the library validate data?](07-runtime-validation.md) and [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md). Check each stage's inputs as the query is built. Reject visible mistakes in TypeScript and all invalid inputs synchronously before calling the driver. This includes discarded fields, unsupported stages, arbitrary expressions, averages, calculated projections and raw fragments. Use the application's driver directly for operations outside this set.

Validate only the final rows, with standard BSON decoding and no coercion. Their types describe successful reads. The server may have processed intermediate values that would fail a full read.

| Case | Observable outcome |
| --- | --- |
| A required `customerId` is missing | MongoDB can group it under `null`. Returning that key fails result validation. If a later stage discards the group or omits the key entirely, there is no key to check. |
| The two amounts are `65` and `"45"` | The sum ignores the string and returns `65`. A count would be `2`. The threshold removes the group without a validation error. A validated total cannot establish that every order contributed. |
| An integer sum reaches `9007199254740993` as a BSON 64-bit integer | Standard decoding leaves a `Long`. Returning it as a numeric total fails at `total`. The same representation rule applies to counts. |
| A decimal sum returns a plain numeric zero because all source amounts were malformed | Returning that value fails the `Decimal128` check. |

MongoDB [promotes numeric results](https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/sum/#result-type) as values overflow. For a successful `number` result, the decoded value must be a JavaScript number. This gives no guarantee of exact arithmetic or safe integer precision. Applications that need every group to succeed must ensure valid source keys, appropriate numeric types and totals within the expected representation. See [What does MongoDB return for paid orders grouped by customer?](04-aggregation-semantics.md) and the driver checks in [How do insert and read documents differ?](06-document-shapes.md).

## Comments

**Resolved** — The developer confirmed the six stages, repeated grouping, sums and row counts, validation of returned keys and totals, and checks across finite alternatives. The developer included direct field copies in projections and extended them to whole embedded documents and arrays. The examples describe release requirements. No live server or MongoShape implementation was exercised.
