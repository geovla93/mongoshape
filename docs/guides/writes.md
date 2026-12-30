# Write documents

Use the [shop schema](collections.md) and a driver `Db` named `nativeDb`. Run the examples against a development database. The batch operations below can change or remove multiple orders.

- [Insert one order](#insert-and-read-an-order) or [an ordered batch](#insert-an-ordered-batch)
- [Update selected fields](#update-selected-fields) or [a nested field](#update-a-nested-field)
- [Replace a complete document](#replace-a-complete-document)
- [Delete matching documents](#delete-matching-documents)
- [Share a transaction with the driver](#share-a-transaction-with-the-driver)

## Insert and read an order

```ts
import { ObjectId } from "mongodb"
import type { InferCollectionInput } from "mongoshape"
import { bindShop, orders } from "./shop.js"

const db = bindShop(nativeDb)
const orderId = await db.shopOrders.insertOne({ customerId: "c1", amount: 65 })
const order = await db.shopOrders.findOne({ id: orderId })
console.log(order?.status, order?.tags) // open []
```

`insertOne` returns the supplied ID or the new ID it generated. An ObjectId root ID may be omitted, while custom string and UUID root IDs are required. Fields with insert defaults and optional fields may also be omitted. The ID type carries through filters, insert results, and equality joins. Use `InferCollectionInput` to name the input type. Narrow untrusted request data before passing it to a typed operation.

Both insert methods accept `maxTimeMS` with the optional session. The value is a nonnegative integer, including `0`.

```ts
import { collection, mongoshape, string } from "mongoshape"

const legacyOrders = collection("legacy_orders", {
  id: string("_id"),
  label: string(),
})
const legacyDb = mongoshape(nativeDb, { schema: { legacyOrders } })
const id = await legacyDb.legacyOrders.insertOne({ id: "order-42", label: "kept" })
// id is a string and can be passed back to typed filters.
await legacyDb.legacyOrders.findOne({ id })
```

```ts
type NewOrder = InferCollectionInput<typeof orders>
const request: unknown = { customerId: "c2", amount: 45 }
if (
  typeof request === "object" &&
  request !== null &&
  "customerId" in request &&
  typeof request.customerId === "string" &&
  "amount" in request &&
  typeof request.amount === "number"
) {
  const input: NewOrder = { customerId: request.customerId, amount: request.amount }
  const id = await db.shopOrders.insertOne(input)
  const found = await db.shopOrders.findOne({ id })
  console.log(found?.customerId, found?.amount)
}
```

## Insert an ordered batch

`insertMany` accepts a nonempty tuple or a typed array of insert inputs. An ordinary array is checked for nonemptiness at runtime. MongoShape checks every supplied field across the batch before running any insert defaults, then prepares and validates every complete document before submitting one ordered driver call. After the driver acknowledges the write, its positional `insertedIds` are returned in input order. The input objects are not changed.

```ts
const existingId = new ObjectId()
const ids = await db.shopOrders.insertMany([
  { customerId: "c2", amount: 45 },
  { id: existingId, customerId: "c3", amount: 30 },
]) // ObjectId[], ids[1] is existingId
```

An invalid input or insert default prevents the batch from reaching MongoDB. A driver write failure is propagated unchanged. With ordered inserts, earlier documents may already have been stored when a later document fails. A network failure can leave the outcome unknown. MongoShape does not automatically retry or roll back the batch. Inspect the driver's partial result before deciding what to do next.

## Update selected fields

`updateOne` and `updateMany` take an explicit typed filter and a nonempty update. Use application field names for both. MongoShape maps them to stored names and calls the driver directly without fetching matching documents. The result contains numeric `matchedCount` and `modifiedCount` values.

```ts
const payment = await db.shopOrders.updateOne(
  { id: orderId, status: "open" },
  { $set: { status: "paid" } },
)
const adjusted = await db.shopOrders.updateMany(
  { status: "paid" },
  { $inc: { amount: 5 } },
)
await db.shopOrders.updateOne({ id: orderId }, { $push: { tags: "priority" } })
await db.shopOrders.updateOne({ id: orderId }, { $addToSet: { tags: "priority" } })
await db.shopOrders.updateOne(
  { id: orderId },
  { $push: { tags: { $each: ["priority", "gift"] } } },
)
await db.shopOrders.updateOne({ id: orderId }, { $pull: { tags: { $in: ["old", "gift"] } } })
await db.shopOrders.updateOne(
  { id: orderId },
  { $mul: { amount: 2 }, $currentDate: { updatedAt: true } },
)
await db.shopOrders.updateOne({ id: orderId }, { $min: { amount: 100 } })
```

With `{ upsert: true }`, MongoShape prepares and validates the possible inserted document before sending the update. Direct equality conditions, `$eq` conditions and unconditional `$and` clauses can supply fields. Ranges and disjunctions cannot establish required values. For array fields, `$all` and singleton or duplicate-only `$in` predicates are rejected because MongoDB can seed a scalar value in the inserted document.

Validation includes every supported update operator. This covers assignments, removals, numeric and date changes, array additions and removals, and `$min` / `$max`. Untouched insert defaults are sent with `$setOnInsert`. A default is not restored when an update operator touches or removes its field.

A default factory can run even when the update matches an existing document. Keep default factories side-effect-free. The result then includes `upsertedCount` and a typed `upsertedId` (`null` when no document was inserted).

```ts
const created = await db.shopOrders.updateOne(
  { customerId: "c4" },
  { $set: { amount: 45 }, $setOnInsert: { status: "open" } },
  { upsert: true },
)
console.log(created.upsertedCount, created.upsertedId)
```

A required field that comes only from a range or disjunction makes the possible insert incomplete, so the call fails locally. `$setOnInsert` requires `upsert: true`. Positional updates cannot be used with upserts.

| Operator | Use |
| --- | --- |
| `$set` | Assign a complete value to a declared field. |
| `$unset` | Remove an optional field, including one with an insert default. |
| `$inc` | Increment a required, non-nullable number or Decimal128 field with the matching numeric type. |
| `$mul` | Multiply a required, non-nullable number or Decimal128 field with the matching numeric type. |
| `$min` / `$max` | Replace a scalar field only when the supplied value is lower or higher. If the field is absent, create it with the supplied value. Values must match the declared field type. |
| `$currentDate` | Set a declared Date field to the current date. Use `true` or `{ $type: "date" }`. |
| `$push` | Append one value or a `$each` batch to a required, non-nullable array. Duplicates are allowed. |
| `$addToSet` | Append one value or a `$each` batch only if absent. Existing duplicates remain and order is unspecified. |
| `$pull` | Remove matching scalar values or elements selected by a typed element condition. |

Array additions accept nullable elements when declared. `$pull` uses the same typed field conditions as `$elemMatch`, maps embedded field names, and removes every matching element. `$push`, `$addToSet` and `$each` accept complete embedded documents without running insert defaults. Invalid elements prevent execution. Partial updates preserve unnamed fields and cannot change root IDs. A malformed field outside the update can still fail validation on a later read.

Use `$` for the first element matched by the update filter, `$[]` for every element, or `$[identifier]` with an `arrayFilters` condition for every element matching that condition. Array filters use application field names and are mapped to stored names. `$` requires a supported matching condition on its target array, such as `$elemMatch` or scalar-array `$contains`. Keep that binding unambiguous by avoiding competing array conditions in other filter branches.

Array filters accept typed scalar comparisons, membership, mapped embedded paths, and `$and`, `$or` or `$nor` combinations. Each identifier must appear in an update path and have exactly one filter. Reusing an identifier for different array paths is rejected because those arrays may have different element shapes.

```ts
await db.shopOrders.updateOne(
  { id: orderId, tags: { $elemMatch: { $eq: "priority" } } },
  { $set: { "tags.$": "urgent" } },
)
await db.shopOrders.updateMany(
  { status: "open" },
  { $set: { "tags.$[tag]": "urgent" } },
  { arrayFilters: [{ tag: { $eq: "priority" } }] },
)
```

`updateOne` and `updateMany` accept `maxTimeMS`, `hint` and `collation` with the optional session. Hints can use a literal index name or a nonempty key document in declared field names, including arrays and embedded documents. MongoShape maps key paths to stored names. `maxTimeMS` is an integer from 0 to 2147483647. Invalid and unsupported options fail before the driver call. `updateOne` rejects an empty filter. An empty filter on `updateMany` can change every document. A multi-document update can leave some changes applied when the driver reports an error. Inspect any attached partial result before deciding whether to retry. Even `$addToSet` only prevents adding another equal value.

```ts
await db.shopOrders.updateOne(
  { id: orderId, status: "open" },
  { $set: { status: "paid" } },
  { hint: { id: 1 }, maxTimeMS: 5000 },
)
```

## Update a nested field

A dotted update path can cross an optional or nullable embedded document only if the filter requires that parent to have a value. Use `$hasValue: true` for either kind of parent or `$ne: null` for a nullable parent. Put the condition at the top level or in `$and`. A condition inside `$or` does not count, even if it appears in every branch.

```ts
await db.shopOrders.updateOne(
  { id: orderId, shipping: { $ne: null } },
  { $set: { "shipping.postalCode": "11527" } },
)
```

The same parent condition applies to dotted `$unset`, `$inc`, `$mul`, `$min`, `$max`, `$currentDate`, `$push`, `$addToSet`, and `$pull` paths. If the order has no address, set the whole field with `$set: { shipping: { postalCode: "11527", country: "GR" } }`.

## Replace a complete document

`replaceOne` requires a nonempty filter and sends a complete replacement without first reading the match. The existing root `_id` is preserved, so leave the declared root ID out of the replacement body. Every required non-root field must be present, including fields with insert defaults. Replacement writes never run insert defaults. Optional fields may be omitted. Omitted declared fields and undeclared fields disappear from the replaced document.

```ts
const replaced = await db.shopOrders.replaceOne(
  { id: orderId },
  { customerId: "c1", amount: 65, status: "paid", tags: [] },
)
console.log(replaced.matchedCount, replaced.modifiedCount)
```

A dotted partial update changes only the selected leaf and keeps its siblings. Setting an embedded parent replaces that parent value, while leaving the rest of the root document in place. A complete replacement removes omitted fields from the root as well as from its embedded values. For example, after a dotted update to `shipping.postalCode`, an undeclared sibling inside `shipping_address` stays. Setting `shipping` to `{ postalCode: "11527", country: "GR" }` removes that sibling but keeps unrelated root fields. `replaceOne` removes both omitted nested fields and unrelated root fields.

A replacement upsert uses the same complete body for a match or insert and never applies insert defaults. An ObjectId root ID can be generated. A string or UUID root ID must be determined by a direct equality or `$eq` equality in the filter, including an unconditional `$and` clause. A range or disjunction cannot supply it.

```ts
const createdOrder = await db.shopOrders.replaceOne(
  { customerId: "c5" },
  { customerId: "c5", amount: 45, status: "open", tags: [] },
  { upsert: true },
)
console.log(createdOrder.upsertedCount, createdOrder.upsertedId)
```

## Delete matching documents

`deleteOne` and `deleteMany` require a typed filter and return the acknowledged deleted count. Filters use application field names and are mapped before the driver call. Both methods return `0` when nothing matches. `deleteOne` accepts only a nonempty filter and removes one matching document. `deleteMany` accepts an empty filter and removes every matching document, so `{}` targets the whole collection.

```ts
const removedCustomerOrders = await db.shopOrders.deleteMany({ customerId: "c1", status: "open" })
const removedOne = await db.shopOrders.deleteOne({ id: orderId })
```

A condition can disappear from a filter at runtime, leaving `{}`. Callers targeting one customer must check that the customer condition is present before `deleteMany`. Otherwise, it can delete every document. An empty `deleteOne` filter fails before the driver call. Delete operations accept `session`, `maxTimeMS`, `hint` and `collation`.

## Share a transaction with the driver

Use this example in place of the earlier update and delete examples, with an open order. Pass `{ session }` as the last argument to each write. Use the same `MongoClient` that owns `nativeDb` and a deployment that supports transactions. The caller controls the transaction lifetime.

```ts
const session = client.startSession()
try {
  session.startTransaction()
  const result = await db.shopOrders.updateOne(
    { id: orderId, status: "open" },
    { $set: { status: "paid" } },
    { session },
  )
  if (result.matchedCount !== 1) throw new Error("Open order not found")
  await nativeDb.collection("payment_audit").insertOne({ orderId }, { session })
  await session.commitTransaction()
} catch (error) {
  if (session.inTransaction()) await session.abortTransaction()
  throw error
} finally {
  await session.endSession()
}
```

Finish database work before calling `client.close()`. Invalid updates and deletes fail before the driver call. Unacknowledged writes fail without exposing counts, and driver errors propagate unchanged. MongoShape rejects an inherited unacknowledged write concern (`w: 0`) before preparing an insert. An acknowledged database override or acknowledged transaction permits the write.

[Query documents](queries.md) · [Adopt MongoShape in an existing app](adoption.md) · [All guides](../../README.md#guides)
