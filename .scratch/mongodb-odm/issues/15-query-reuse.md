# Which forms of query reuse must preserve inference?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 11, 13
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Beyond a filter stored in a variable, which ways of sharing filters, projections and pipeline fragments must the first release support?

Start from the plain objects in [How should a typed query or write read at the call site?](11-query-api.md). Compare a function returning `{ status: "paid" }` with one that preserves the literal using `satisfies Partial<Order>`. Can a saved address condition still authorize a postal code change when returned from a function? Check that a condition inside OR still fails.

Use the query prototype to try a helper selecting one of two fields. For [How should a pipeline expose fields after each stage?](13-pipeline-api.md), compare continuing the saved `totals` chain with returning it from a function or extracting just the group object. What happens when its field references widen to `string`? Try a reusable condition on `total` before and after grouping. Where do ordinary functions preserve the checks, and where is extra type information or an explicit rejection needed?

For each form, consider what the editor can infer, where it reports a mistake and whether precision makes completion slow or the diagnostic hard to understand. Keep the agreed guarantees for every supported form.

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [How should a typed query or write read at the call site?](11-query-api.md)
- [How should a pipeline expose fields after each stage?](13-pipeline-api.md)

## Answer

Use plain objects and ordinary TypeScript functions. Apply the same checks to inline values, saved values and function results. Check every alternative visible in the type at the call. A function can return a filter, a projection, a stage argument or a lazy query. MongoShape needs no new helper, duplicate document interface or caller-supplied result type.

Use `satisfies` to check a literal while retaining its precise type. A const assertion (`as const`) can also preserve literals and tuples. Neither is required when inference already retains enough information. Reject an argument that has lost information needed to check the operation or infer its output. Never substitute the full document or `any`. Keep [runtime input and result checks](07-runtime-validation.md), including for keys hidden by an annotation.

### Returning a filter

Use the inferred full read type from [How should developers declare a collection?](08-collection-definition.md) and the optional, nullable address from [How can an application adopt MongoShape while older orders lack declared fields?](16-existing-orders.md).

```ts
type Order = InferCollectionSelect<typeof orders>
const byCustomer = (customerId: string) => ({ customerId })
const paid = () => ({ status: "paid" } satisfies Partial<Order>)
const widened = () => ({ status: "paid" })

db.shopOrders.find(byCustomer("c1"))
await db.shopOrders.countDocuments(paid())
db.shopOrders.find(widened()) // Error at widened() because status could be any string.
```

`customerId` accepts a string. The status field only accepts `"open" | "paid"`. A fresh object checked with `satisfies Partial<Order>` catches `statuz` where it is written. Without that context, a function returning `{ customerId: "c1", statuz: "paid" }` must still fail at the call that consumes its result. Use `Partial<Order>` only for simple equality examples. Operators and dotted paths follow [How should a typed query or write read at the call site?](11-query-api.md).

### Returning a condition for a nested change

```ts
const withAddress = () => ({ shipping: { $ne: null } })
const change = { $set: { "shipping.postalCode": "11527" } }

await db.shopOrders.updateOne({ id: orderId, ...withAddress() }, change)
await db.shopOrders.updateOne({ $and: [{ id: orderId }, withAddress()] }, change)
```

For a nested change, every possible filter must require each optional or nullable parent outside `$or`. A returned `$ne: null` works for nullable shipping. A returned `$hasValue: true` also works if it retains the literal `true`. Reject a widened `boolean`. When extracting an entire `$and`, keep its nonempty tuple and the conditions it guarantees, for example with `as const`.

- Reject `{ $or: [{ id: orderId }, withAddress()] }` for this change. Even repeating the condition inside every OR branch cannot authorize the change.
- Reject `{ $and: [{ id: orderId }, flag ? withAddress() : { amount: 10 }] }`. The second alternative permits an order without an address. An unconditional address condition elsewhere in the AND would suffice.
- Recheck the actual filter and change before sending the write. Report a missing condition against the changed path and identify the parent it requires.

### Selecting one field

```ts
function selectOne(field: "customerId" | "amount") {
  return (field === "customerId"
    ? { id: 0, customerId: 1 }
    : { id: 0, amount: 1 }) satisfies Partial<Record<keyof Order, 0 | 1>>
}

const projection = selectOne(field) // field has already been narrowed
const rows = await db.shopOrders.find({}, { projection }).toArray()
for (const row of rows) {
  // row.amount fails here
  if ("amount" in row) row.amount.toFixed(2)
  else row.customerId.toUpperCase()
}
```

Infer `{ customerId: string } | { amount: number }` per row. `findOne` also permits `null`. The function above exposes both alternatives even for `selectOne("amount")`. A function whose return type exposes only the amount projection yields only the amount row. Validate the selected branch on each execution.

Preserve complete alternatives, including the literal flags. Reject a helper that widens the flags to `number`, a broad annotation that erases the selection, or `{ id: 0, [field]: 1 }` when the computed key loses the alternatives. Check extra keys on every branch, including a saved projection with both `customerId` and `statuz`.

### Sharing a pipeline

```ts
const makeTotals = () => db.shopOrders.aggregate({ session })
  .match(paid())
  .group({ _id: "$customerId", total: { $sum: "$amount" } })

const atLeast = (n: number) => ({ total: { $gte: n } })
const totals = makeTotals()
const qualifying = totals.match(atLeast(100))
const ranked = totals.sort({ total: -1, _id: 1 })
  .project({ _id: 0, customerId: "$_id", total: 1 })

const qualifyingRows = await qualifying.toArray() // { _id: string, total: number }[]
for await (const row of ranked) {
  console.log(row.customerId, row.total) // string, number
}
```

A saved chain and one returned by a function retain the same current row. A pipeline branch inherits the captured stages and session. Adding stages leaves the source and its other branches unchanged. Given customers with totals 110 and 65, `qualifying` returns only the first customer. Both `totals` and `ranked` still return both customers, even when consumed after `qualifying`. Each consumption opens its own cursor.

Check saved stage arguments against the row where they are used. Accept `atLeast(100)` after grouping. Reject it at `.match(atLeast(100))` on the original orders, and reject a paid-status filter after grouping. After the rename only `customerId` and `total` remain on `ranked`.

```ts
const byCustomerId = { _id: "$customerId", total: { $sum: "$amount" } } as const
const grouped = db.shopOrders.aggregate({ session }).match(paid()).group(byCustomerId)
// Inferred row { _id: string, total: number }
```

The same object without literal preservation widens both references to `string`. Reject it at `.group(byCustomerId)` and identify the invalid reference. The inline group in `makeTotals` needs no annotation.

### Editor feedback

Offer current fields where the context supplies a row. In a match on either `totals` or `makeTotals()`, offer `_id` and `total`. On `ranked`, offer `customerId` and `total`. A standalone object has no collection context until the developer supplies one or passes it to an operation.

Locate visible errors at the offending key or value when context allows, otherwise at the argument that consumes it. Name the invalid field, missing condition or widened value in the diagnostic. Check completion responsiveness and diagnostic readability on these examples alongside their inline equivalents. Exact diagnostic text, compiler codes and a fixed latency threshold are outside the guarantee.

## Comments

**Prototype checks** — Ran TypeScript 5.9.3 and its language service with the [agreed compiler settings](05-compatibility.md), driver 8.0.0 types and the stand-in declarations from [How should a typed query or write read at the call site?](11-query-api.md) and [How should a pipeline expose fields after each stage?](13-pipeline-api.md). Returned filters, complete projection alternatives and continued chains retained the expected checks when their literals survived. Saved and returned chains offered the same fields. The median time for repeated match completions was under a millisecond in this small, warmed-up sketch. Some invalid arguments produced several hundred characters of type details.

The sketch incorrectly exposed the full order for a computed key or a broad projection annotation, accepted a saved projection with an extra key and allowed a conditional address check inside AND. These are release regression cases. Only the type sketches were exercised. Runtime branch independence and driver behavior still need verification.

**Resolved** — The developer confirmed ordinary functions, complete projection alternatives, required parent conditions on every possible filter, reusable stage arguments, independent pipeline branches and the editor expectations above.
