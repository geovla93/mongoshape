# How should a typed query or write read at the call site?

Status: resolved
Type: prototype
Label: wayfinder:prototype
Blocked by: 01, 08, 09, 10, 17
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which interface best communicates what the caller may filter, return and change?

Start both examples from `db.shopOrders` using [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md). Where does the caller pass a session for a read or a write? Show a projected query consumed with `toArray()` and `for await`.

Compare MongoDB-shaped objects with composable expressions on the same supported operations. Include selecting just the customer ID, trying to access an omitted amount, applying an invalid update to a nested field and reusing a condition. Show inferred results and diagnostics at the point where a developer would see them.

Try a saved filter containing both `customerId` and `statuz`. Show how a caller narrows a runtime field name to `customerId` or `amount`, selects just that field with the order ID excluded and safely uses the result. Include the mapping from `id` to `_id` and `customerId` to `customer_id`. If both inline and chained projections are candidates, do they infer the same result for the same selected fields?

Compare selecting `shipping`, selecting only `shipping.postalCode` and asking for distinct postal codes. How does a caller express a present, non-null address condition when changing the postal code? Show the diagnostic when that condition is missing or appears only inside OR. How does an explicit request to update all orders differ from an accidentally empty filter?

How does the caller recognize and inspect a validation error when a selected `amount` is a string? Show how to distinguish a result failure from an input failure and a driver error. See [When should the library validate data?](07-runtime-validation.md).

Use the lookup from [How should field name mapping work across operations?](17-field-name-mapping.md). Where does the editor flag `shipping.postal_code`? Show both paths on a result error for a numeric postal code.

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [How should developers declare a collection?](08-collection-definition.md)
- [Which read and write operations belong in the first release?](09-operation-coverage.md)
- [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md)
- [How should field name mapping work across operations?](17-field-name-mapping.md)

## Answer

Use MongoDB-shaped objects with application field names. Put the projection in the options of `find` or `findOne`. Both prototypes inferred the same customer-only row, and inline options work for the immediate `findOne` promise as well as a lazy `find`. Field expressions located typos earlier, but required extra imports and field references for routine operations. Keep plain objects throughout, with no filter helper or chained projection.

[Explore the chosen API](file:///private/tmp/mongoshape-query.BFpCRNhQ/.scratch/mongodb-odm/prototypes/query-objects.prototype.html). The examples use the orders from [How should developers declare a collection?](08-collection-definition.md) with optional nullable shipping as in [How can an application adopt MongoShape while older orders lack declared fields?](16-existing-orders.md).

### Reads and saved filters

```ts
const query = db.shopOrders.find({ status: "paid" }, {
  projection: { id: 0, customerId: 1 },
  session
})

const rows = await query.toArray() // { customerId: string }[]
for await (const row of query) {
  console.log(row.customerId)       // string
  // row.amount                     // TS2339 at amount
}
```

Each consumption opens a fresh cursor. `findOne(filter, options)` returns a promise of the inferred row or `null`. Omit the projection for a full read. Use `1` to include and `0` to exclude. Keep the ID by default. Only the ID may differ from the projection mode.

```ts
import type { InferCollectionSelect } from "mongoshape"
type Order = InferCollectionSelect<typeof orders>
const byCustomer = { customerId: "c1" }
const count = await db.shopOrders.countDocuments(byCustomer, { session })
const order = await db.shopOrders.findOne(byCustomer, {
  projection: { amount: 0 }, session
}) // Omit<Order, "amount"> | null

const paid = { status: "paid" } satisfies Partial<Order>
const paidCount = await db.shopOrders.countDocuments(paid)
const page = await db.shopOrders.find(paid, {
  projection: { id: 0, customerId: 1 },
  sort: { amount: -1, id: 1 },
  skip: 0, limit: 1, session
}).toArray()
```

The customer ID already has type `string`. In a mutable object, `status: "paid"` widens to `string`, which is too broad. For this equality condition, `satisfies Partial<Order>` preserves the literal using the inferred full read type. That example covers direct equality only. Operators and dotted paths follow the filter rules below.

Use the final options object for `session` on every operation. Both document reads accept `sort` in key order, with `1` ascending and `-1` descending, even on omitted scalar fields. Only `find` takes `skip` and `limit`. Pass `{}` when supplying options for an unfiltered read. Use `find()` for an unfiltered full read without options.

### Choosing one field at runtime

```ts
const field = readField() // string from the application
if (field === "customerId" || field === "amount") {
  const rows = await db.shopOrders.find({}, {
    projection: field === "customerId"
      ? { id: 0, customerId: 1 }
      : { id: 0, amount: 1 }
  }).toArray()

  for (const row of rows) { // { customerId: string } | { amount: number }
    console.log("amount" in row
      ? row.amount.toFixed(2)
      : row.customerId.toUpperCase())
  }
}
```

Narrow the name before building the query. Use two complete projections to keep the alternatives visible. Direct access to `row.amount` before the row check fails. Validate only the chosen branch for this execution.

### Paths and conditions

[How should field name mapping work across operations?](17-field-name-mapping.md) shows the equivalent driver lookup. This is the typed form.

```ts
const customers = await db.shopOrders.find(
  { customerId: "c1" },
  { projection: { id: 0, customerId: 1, "shipping.postalCode": 1 } }
).toArray()
// Array<{ customerId: string, shipping?: { postalCode: string } }>
```

The driver receives `customer_id`, `_id` and `shipping_address.postal_code` in the corresponding positions. With the ID excluded, compare these results.

| Call on `db.shopOrders` | Inferred value after consumption | Stored null address |
| --- | --- | --- |
| `find({}, { projection: { id: 0, shipping: 1 } }).toArray()` | `{ shipping?: { postalCode: string } \| null }[]` | `{ shipping: null }` |
| `find({}, { projection: { id: 0, "shipping.postalCode": 1 } }).toArray()` | `{ shipping?: { postalCode: string } }[]` | `{}` |
| `distinct("shipping.postalCode", {}, { session })` | `string[]` | No entry |

Use direct equality or `$eq`, `$ne`, `$in`, `$nin`, `$lt`, `$lte`, `$gt`, `$gte` and `$exists` on the targets allowed by [Which read and write operations belong in the first release?](09-operation-coverage.md). Sibling conditions combine with AND. Use nonempty `$and` and `$or` arrays for groups. On nullable scalar or embedded fields, equality to `null` includes missing keys. Inequality to `null` requires a present non-null value.

Alongside `$exists`, MongoShape supplies `$isNull`, `$contains` and `$hasValue`. For the array examples add `tags: array(string().nullable()).nullable().optional()`.

| Condition | Matches |
| --- | --- |
| `{ tags: { $exists: false } }` | Missing key |
| `{ tags: { $isNull: true } }` | Stored null array. Use the same test for any nullable field's own null. |
| `{ tags: { $contains: null } }` | An array with a null element. Use `$contains` for scalar element membership. |
| `{ shipping: { $hasValue: true } }` | A present, non-null embedded document, including when its declaration allows omission alone |

### Writes and their scope

```ts
const id = await db.shopOrders.insertOne(
  { customerId: "c1", amount: 45 }, { session }
) // ObjectId
const ids = await db.shopOrders.insertMany([
  { customerId: "c2", amount: 30 },
  { customerId: "c3", amount: 65 }
], { session }) // ObjectId[] in input order

const result = await db.shopOrders.updateOne(
  { id: orderId, shipping: { $ne: null } },
  { $set: { "shipping.postalCode": "11527" } },
  { session }
) // { matchedCount: number, modifiedCount: number }

await db.shopOrders.updateOne(
  { id: orderId },
  { $inc: { amount: 5 }, $unset: { shipping: 1 } },
  { session }
)
const deleted = await db.shopOrders.deleteOne({ id: orderId }, { session }) // number
```

These calls illustrate independent changes. For a nested change require `$hasValue: true` or, on a nullable parent, `$ne: null` for every optional or nullable ancestor. The condition may be in an explicit AND. A presence test or a condition inside OR cannot satisfy it. Missing and null addresses give zero matches with the valid filter. To create an address, set the complete `shipping` value.

Updates and deletes always require a filter argument. `updateOne` and `deleteOne` reject `{}`. The multi-document forms have the same result types as their single-document counterparts. **Any empty multi-document filter matches every document**, even if the caller lost a condition while assembling it.

```ts
await db.shopOrders.updateMany({}, { $set: { status: "paid" } }, { session })
const filter: { customerId?: string } = {}
// In a separate example this deletes every order.
const removed = await db.shopOrders.deleteMany(filter, { session })
```

An application expecting a specific customer must check that condition before the call. An empty filter still cannot authorize a nested change that requires a parent condition.

### What the editor flags

| Mistake | Location in the TypeScript sketch |
| --- | --- |
| `const saved = { customerId: "c1", statuz: "paid" }` followed by `db.shopOrders.find(saved)` | TS2345 at `saved` in the call. The diagnostic names `statuz`. |
| `db.shopOrders.find({ "shipping.postal_code": "10558" })` | TS2353 on the mixed path key. Use `shipping.postalCode`. |
| `$set: { "shipping.postalCode": 11527 }` with the correct filter | TS2322 on the key. A number cannot satisfy the string field. |
| Same change with a string but only `{ id: orderId }`, `$exists: true` or `{ $or: [{ id: orderId }, { shipping: { $ne: null } }] }` | TS2322 on the changed path. The diagnostic identifies the missing shipping condition outside OR. |
| `updateOne({}, change)` | TS2345 at `{}`. A nonempty filter is required. |

The codes describe the prototype compiler run. Preserve the checks and useful locations as declarations evolve. Recheck every input at runtime, including extra keys hidden by a narrower annotation.

### Inspecting failures

```ts
import { MongoError } from "mongodb"
import { MongoShapeValidationError } from "mongoshape"

try {
  const amounts = await db.shopOrders.find({}, {
    projection: { id: 0, amount: 1 }
  }).toArray()
} catch (error) {
  if (error instanceof MongoShapeValidationError) {
    const { operation, phase, path, storedPath, rowIndex,
      reason, expected, actual } = error
    const source = phase === "result" ? "Returned data"
      : phase === "input" ? "Operation input" : "Insert default"
    console.log(source, operation, phase, path, storedPath, rowIndex,
      reason, expected, actual)
  } else if (error instanceof MongoError) {
    console.error("Driver failure", error.name)
    throw error // original driver error
  } else {
    throw error
  }
}
```

Keep construction and consumption inside the `try`. Invalid lazy inputs throw synchronously. Invalid results and failures in immediate operations reject or interrupt iteration. Report the first failure, including a zero-based `rowIndex` when applicable. Omit raw values and omit `storedPath` when unchanged or unknown.

| Failure | Operation and phase | Paths | Details |
| --- | --- | --- | --- |
| Fourth returned amount is a string | `find`, `result` | `amount` | `rowIndex: 3`, type mismatch, expected `number`, actual `string` |
| First returned postal code is numeric | `find`, `result` | `shipping.postalCode` and `shipping_address.postal_code` | `rowIndex: 0`, type mismatch, expected `string`, actual `number` |
| Insert with a string field `statuz` hidden by an annotation | `insertOne`, `input` | `statuz` | Unknown field, expected a declared field, actual `string`. No driver call. |

A failed insert default has phase `default`. Preserve the original driver error and partial result as described in [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md).

## Comments

**Initial comparison** — [Compare MongoDB-shaped objects with field expressions](file:///private/tmp/mongoshape-query.BFpCRNhQ/.scratch/mongodb-odm/prototypes/query-api.prototype.html). The self-contained page includes downloadable TypeScript sketches. To recover the comparison from the local prototype branch, open the file produced by this command.

```sh
git show prototype/query-api:.scratch/mongodb-odm/prototypes/query-api.prototype.html > /tmp/query-api.prototype.html
```

TypeScript 5.9.3 checked both sketches with the settings from [Which environments must the npm package support?](05-compatibility.md), MongoDB 8.0.0 driver types and example-specific MongoShape declarations. Inline and chained projections inferred the same customer-only row. TypeScript rejected the saved object at `find(saved)` and named `statuz` in the diagnostic. With expressions it flagged `o.statuz` directly and suggested `status`.

The browser walkthroughs cover projection choices, missing and null addresses, nested changes, write scope and failures. The page simulates results in memory. No package implementation or database was involved.

**First round** — The developer chose MongoDB-shaped filters and updates, with an inline `projection` on both `find` and `findOne`. Omit chained projections. Accept `{}` for all documents on `updateMany` and `deleteMany`. This revises the multi-document filter rule in [Which read and write operations belong in the first release?](09-operation-coverage.md).

**Second round** — The developer kept single-document filters nonempty and chose plain saved objects without a filter helper. Pass options last. Inserts return IDs, updates return matched and modified counts, and deletes return a number. Inspect validation failures with `instanceof MongoShapeValidationError`.

**Resolved** — The developer confirmed the revised API and the `$isNull`, `$contains` and `$hasValue` conditions. [Explore the chosen object API](file:///private/tmp/mongoshape-query.BFpCRNhQ/.scratch/mongodb-odm/prototypes/query-objects.prototype.html). The comparison above preserves the earlier alternatives. Recover the chosen demo from the same local branch.

```sh
git show prototype/query-api:.scratch/mongodb-odm/prototypes/query-objects.prototype.html > /tmp/query-objects.prototype.html
```

The revised walkthrough covers 37 cases. The TypeScript sketch accepted both saved-filter examples and distinguished the two projection alternatives. The browser showed the difference between a missing key, a null array and a null element, and between an empty multi-document filter and an unguarded nested change. Compiler results come from stand-in declarations. Database behavior is simulated.
