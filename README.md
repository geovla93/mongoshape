# MongoShape

MongoShape provides typed collection definitions, inserts and validated reads for MongoDB applications. It is an ESM package. Your application owns the MongoDB client, database and session, and MongoShape uses your application's MongoDB driver installation.

## Install

For a new application using MongoDB driver 8, install MongoShape and the driver.

```sh
pnpm add mongoshape mongodb@^8
```

Set the package to ESM in `package.json`.

```json
{
  "type": "module"
}
```

For an existing application, first check that its Node and MongoDB driver versions are supported, then install MongoShape.

```sh
pnpm add mongoshape
```

Supported Node versions are `^22.24.0 || ^24.0.0 || ^26.0.0`. Supported MongoDB driver versions are `^7.6.0 || ^8.0.0`. Supported MongoDB Server versions are 8.0.x, 8.3.x and 9.0.x. Upgrade unsupported versions before installing. Package managers may warn or fail when versions conflict. Overriding a conflict is outside the support range.

Supported TypeScript versions are 5.9.x, 6.0.x, 7.0.x and 7.1.x. For TypeScript with Node 24, install TypeScript 5.9 and the matching Node types.

```sh
pnpm add -D typescript@5.9.3 @types/node@^24
```

Use strict checking and include the Node types. Keep declaration checking enabled with `skipLibCheck: false`.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "exactOptionalPropertyTypes": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": false,
    "types": ["node"]
  }
}
```

For bundlers, pair `module: "ESNext"` with `moduleResolution: "bundler"`.

## Find an order

Set `MONGODB_URI` to your MongoDB connection string. This example seeds through the driver, passes a session to the lookup, handles a missing order and reports validation errors.

```ts
import { MongoClient, ObjectId } from "mongodb"
import {
  collection,
  type InferCollectionInput,
  type InferCollectionSelect,
  type InferQueryRow,
  mongoshape,
  number,
  object,
  objectId,
  oneOf,
  string,
  MongoShapeValidationError,
} from "mongoshape"

const uri = process.env.MONGODB_URI
if (uri === undefined) throw new Error("MONGODB_URI is required")

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]).default("open"),
  shipping: object("shipping_address", {
    postalCode: string("postal_code"),
    country: string(),
  }).nullable().optional(),
})
const customers = collection("customers", {
  id: objectId("_id"),
  code: string("customer_code"),
  displayName: string("display_name"),
})
const client = new MongoClient(uri)
await client.connect()

try {
  const nativeDb = client.db("shop")
  const db = mongoshape(nativeDb, { schema: { shopOrders: orders, shopCustomers: customers } })
  const orderId = new ObjectId()
  await nativeDb.collection("orders").insertOne({
    _id: orderId,
    customer_id: "c1",
    amount: 65,
    status: "open",
    shipping_address: { postal_code: "10558", country: "GR" },
  })

  const session = client.startSession()
  try {
    const found = await db.shopOrders.findOne({ id: orderId }, { session })
    if (found === null) {
      console.log("Order not found")
    } else {
      console.log(found.customerId, found.amount)
    }
  } finally {
    await session.endSession()
  }
} catch (error) {
  if (error instanceof MongoShapeValidationError) {
    console.error(error.operation, error.phase, error.path, error.reason, error.expected, error.actual)
  } else {
    throw error
  }
} finally {
  await client.close()
}
```

`shopOrders` is the application binding and targets the stored collection `orders`. Filters and returned documents use application field names. Direct driver calls use stored names such as `_id` and `customer_id`. The lookup result has required `id`, `customerId`, `amount` and `status` fields, or is `null` when no order matches.

In both `collection` and `object` field maps, every own string key must be enumerable. A non-enumerable string key causes a `TypeError` when you define the collection or embedded document.

## Save and consume a find

`find()` returns a lazy query. Consume it as a validated array or stream it with `for await`. Each consumption runs the captured filter again with a fresh driver cursor, so a saved query can see documents inserted after it was created. Breaking out of iteration closes that cursor. If you pass a session, MongoShape forwards it to each execution. The caller owns the session lifecycle.

```ts
const customerOrders = db.shopOrders.find({ customerId: "c1" }, { session })
const rows = await customerOrders.toArray()
for await (const order of customerOrders) {
  console.log(order.customerId, order.amount)
  break
}
```

The array elements and iteration variables are full reads, and each returned document is validated before it is exposed. A malformed row rejects `toArray()` as a whole. Async iteration can yield earlier valid rows before it rejects.

## Project a read

Put a MongoDB inclusion or exclusion projection beside the session in the read options. Keep the ID by default. An ID-only inclusion such as `{ id: 1 }` returns only the ID, while `{ id: 1, amount: 0 }` keeps the other fields and excludes `amount`. Arrays are selected whole. The returned type contains only the selected fields, and result validation checks those fields before returning a row. A projection must select at least one path. An empty projection is rejected so its type cannot be mistaken for a full read.

```ts
const customers = await db.shopOrders
  .find({}, { projection: { id: 0, customerId: 1 } })
  .toArray() // { customerId: string }[]

const withoutAmount = await db.shopOrders.findOne({}, { projection: { amount: 0 } })
// { id: ObjectId; customerId: string; status: "open" | "paid" } | null

function chooseField(field: "customerId" | "amount") {
  return field === "customerId"
    ? ({ id: 0, customerId: 1 } as const)
    : ({ id: 0, amount: 1 } as const)
}

const chosen = await db.shopOrders.find({}, { projection: chooseField("amount") }).toArray()
for (const row of chosen) {
  if ("amount" in row) console.log(row.amount.toFixed(2))
  else console.log(row.customerId.toUpperCase())
}
```

Projections accept inline, saved and function-returned objects when their selected keys and `0`/`1` flags stay precise. Mixed modes, overlapping paths, array element paths, unknown keys, widened flags and broad annotations are rejected. Mutating a supplied projection after creating a lazy query does not change it.

With a declared optional or nullable address, selecting the whole address keeps that optionality and nullability. Selecting only a postal code makes the projected parent optional and omits it when the stored parent is missing or null. Nested exclusions keep a null parent. Application paths such as `shipping.postalCode` are translated to the stored field names before the driver call.

## Sort and page a read

Both `find` and `findOne` accept a sort with 1 to 32 declared scalar field paths. Sort keys use application names and keep the caller's order. Sort fields do not become part of the projected result. A direction of `1` sorts ascending and `-1` sorts descending. Only `find` accepts `skip` and `limit`. Skip is a nonnegative integer, and limit is a positive integer.

```ts
const customerPage = await db.shopOrders
  .find({}, {
    projection: { id: 0, customerId: 1 },
    sort: { amount: -1, id: 1 },
    skip: 20,
    limit: 10,
  })
  .toArray() // { customerId: string }[]

const firstCustomer = await db.shopOrders.findOne(
  {},
  { projection: { id: 0, customerId: 1 }, sort: { amount: -1, id: 1 } },
)
```

MongoShape maps each sort path to its stored field name and adds no implicit tie-breaker. Include a unique field such as `id` when stable order among ties matters. Invalid sort paths, directions, sort widths and page sizes fail before the driver is called.

## Count matches and list distinct values

Counts and distinct scalar values use their own filter across the full selection. They do not inherit `find` paging options. Paths and filters use application names, and MongoShape maps them before calling the driver.

```ts
const paidCount = await db.shopOrders.countDocuments({ status: "paid" }, { session })
const customers = await db.shopOrders.distinct("customerId", { status: "paid" }, { session })
const postalCodes = await db.shopOrders.distinct("shipping.postalCode", {}, { session })
```

`countDocuments` returns a number and returns `0` when nothing matches. `distinct` returns each validated scalar value once and returns `[]` when nothing matches. Missing paths and missing or null parents contribute no postal code. A nullable postal-code leaf can contribute `null`. Results never contain `undefined`. Array and embedded-document paths, paths through arrays and unsupported options are rejected before the driver call. If any returned scalar has the wrong type, the whole distinct operation rejects with a `MongoShapeValidationError` for that path.

## Unwind array elements

`unwind` emits one row for each array occurrence. Repeated values remain repeated. The default drops documents whose array is missing, null or empty. Set `preserveNullAndEmptyArrays: true` to retain those documents; missing and empty arrays produce a row without that field, while an explicit null remains null. A nullable array element remains nullable in either mode.

```ts
const tagOccurrences = db.shopOrders.aggregate().unwind("$tags")
const allTagParents = db.shopOrders.aggregate().unwind("$tags", {
  preserveNullAndEmptyArrays: true,
})
```

The first query's `tags` field is one element per row. In the preserved query it is optional because MongoDB can emit a parent with no `tags` field. Both queries keep the field's declared element nullability. Later stages can match or group using the resulting shape.

## Group paid orders

Start an aggregation with an optional session and build it with `match` and `group`. Filters and group references use application names. MongoShape maps them to stored names before the driver call. The group replaces the order shape with its `_id` key and accumulator fields, so the next filter can use `total` but cannot use `status` or `amount`.

```ts
const totals = db.shopOrders.aggregate({ session })
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })

const qualifying = totals.match({ total: { $gte: 100 } })
const rows = await qualifying.toArray() // { _id: string, total: number }[]
```

The saved pipeline is lazy. Each `toArray()` call or `for await` loop runs it with a fresh cursor, forwards its session and validates only the final rows before exposing them. Breaking from async iteration closes the cursor. Stage arguments are checked synchronously and captured when each method is called. A numeric `$sum` ignores missing, null and nonnumeric stored values, so a valid returned total does not prove that every source amount was valid.

## Join matching collections

Use `lookup` to add every matching full document from another collection in the same database binding. The left field comes from the current query row; the right field comes from the selected collection definition. Both fields must be required non-nullable strings or ObjectIds of the same kind.

```ts
const enrichedOrders = db.shopOrders.aggregate({ session }).lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "matches",
})
type EnrichedOrder = InferQueryRow<typeof enrichedOrders>
// matches: InferCollectionSelect<typeof customers>[]
```

The stage uses application names in the call and maps them to stored names in one `$lookup` stage. A row with no matches keeps an empty `matches` array, while multiple matches stay separate and MongoDB does not promise their order. The query keeps its parent cursor and session and performs no secondary reads. Index the foreign key in MongoDB when the collection size and query pattern call for it; MongoShape does not create that index. MongoDB can match missing keys in malformed stored data, and final-row validation checks the returned rows when they are consumed.

The local field is resolved against the row produced by the preceding stages. A projection can rename it, or a group can make it the string `_id`; the old source field is unavailable after projection. `matches` is an array of full mapped customer documents. Filter its elements with `$elemMatch`, then use `unwind` when later stages need one customer document per row:

```ts
const buyers = db.shopOrders
  .aggregate()
  .project({ buyer: "$customerId", amount: 1 })
  .lookup({ from: "shopCustomers", localField: "buyer", foreignField: "code", as: "matches" })
  .match({ matches: { $elemMatch: { displayName: "Ada" } } })

const totalsWithCustomers = db.shopOrders
  .aggregate()
  .group({ _id: "$customerId", total: { $sum: "$amount" } })
  .lookup({ from: "shopCustomers", localField: "_id", foreignField: "code", as: "matches" })
```

Use `sort` for one to 32 distinct current scalar paths, with each direction set to `1` or `-1`. `skip` accepts a nonnegative safe integer and `limit` a positive safe integer. Paging works with or without a sort. Supply a unique tie-breaker for predictable pages. Each stage returns a new pipeline branch. The same saved totals can feed both reports.

```ts
const leaders = totals
  .sort({ total: -1, _id: 1 })
  .limit(10)
  .project({ _id: 0, customerId: "$_id", total: 1 })
const laterPage = totals.sort({ total: -1, _id: 1 }).skip(10).limit(10)
```

Selections of declared fields keep their field name mappings through a projection. A new alias such as `customerId` uses its literal output name in later sorts.

Group by a scalar field reference or use `null` to combine all incoming rows. If the field or a parent is optional or nullable, missing and null values share a group with `_id: null`. `$count: {}` counts every row, including those skipped by `$sum`. A Decimal128 sum requires the field and all its parents to be required and non-nullable. JavaScript numbers cannot represent every integer above `Number.MAX_SAFE_INTEGER` exactly, and floating-point sums can round. MongoShape rejects a returned BSON `Long` for numeric totals or counts, and rejects a plain number such as `0` when a Decimal128 result is expected.

Use a flat object under `_id` to group by multiple named scalar components. Every referenced field and embedded parent must be required and non-nullable on every incoming alternative. Component names are literal in the resulting embedded key, and each reference still resolves through the collection's field mapping.

```ts
const byCustomerAndStatus = db.shopOrders.aggregate().group({
  _id: { customer: "$customerId", state: "$status" },
  total: { $sum: "$amount" },
  orders: { $count: {} },
})
// { _id: { customer: string, state: "open" | "paid" }, total: number, orders: number }[]
```

Each component stays available to later stages by its literal key name. You can filter, sort, project an alias, or group again from one component:

```ts
const paidCustomers = byCustomerAndStatus
  .match({ "_id.state": "paid" })
  .sort({ "_id.customer": 1 })
  .project({ _id: 0, customerId: "$_id.customer", total: 1 })

const totalsByStatus = byCustomerAndStatus.group({
  _id: "$_id.state",
  total: { $sum: "$total" },
})
```

The whole embedded key remains a document, so it cannot be sorted or grouped as a scalar.

`$min` and `$max` accept references to number, Decimal128 or Date fields. They preserve the field kind, including BSON Decimal128 and JavaScript Date results. Their output becomes nullable when the referenced field or a parent can be absent or null. Use the literal output aliases in later pipeline stages.

This example combines all qualifying customer rows into one summary with their total and count.

```ts
const summary = qualifying.group({
  _id: null,
  sum: { $sum: "$total" },
  customers: { $count: {} },
})
```

Two paid orders of 65 and 45 for the same customer give `{ _id: null, sum: 110, customers: 1 }` when that customer alone qualifies.

Use extrema to report a range from those per-customer totals:

```ts
const range = qualifying.group({
  _id: null,
  low: { $min: "$total" },
  high: { $max: "$total" },
})
```

`$avg` accepts numeric and Decimal128 field references and preserves the operand's result kind. Its result is nullable when the referenced field or a parent can be missing or null. MongoDB ignores missing, null and nonnumeric values for `$avg`, while `$count` still counts those rows. For example, numeric amounts `65` and `"45"` produce an average of `65` and a count of `2`. A valid average therefore validates the returned aggregate row; it does not prove that every source amount was numeric.

```ts
const averages = db.shopOrders.aggregate({ session })
  .match({ status: "paid" })
  .group({
    _id: "$customerId",
    mean: { $avg: "$amount" },
    orders: { $count: {} },
  })
```

## Build reports with facets

Use `facet` to run a nonempty set of named, independent pipeline branches over the same incoming rows in one aggregate command. Each callback receives the current row shape and can use `match`, `group`, `sort`, `skip`, `limit`, `project`, `lookup` and `unwind`. It must return a staged branch. Branches cannot execute their own cursors or sessions, and the original pipeline remains reusable.

```ts
const report = totals.facet({
  leaders: (branch) => branch
    .sort({ total: -1, _id: 1 })
    .limit(10)
    .project({ _id: 0, customerId: "$_id", total: 1 }),
  summary: (branch) => branch.group({
    _id: null,
    customers: { $count: {} },
    revenue: { $sum: "$total" },
  }),
})

const rows = await report.toArray()
// [{ leaders: { customerId: string, total: number }[],
//    summary: { _id: null, customers: number, revenue: number }[] }]
```

A facet replaces the input row, including its root ID. Each alias is a required mutable array of that branch's final rows. With no input rows, MongoDB still returns one document whose arrays are empty. A projection after the facet can keep, rename or discard those arrays.

A detail branch can join and unwind rows while a sibling summary continues to count customers and revenue from the original facet input. Keep the summary independent of the expanded detail rows:

```ts
const joinedReport = db.shopOrders
  .aggregate({ session })
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })
  .facet({
    leaders: (branch) =>
      branch
        .sort({ total: -1, _id: 1 })
        .limit(10)
        .lookup({ from: "shopCustomers", localField: "_id", foreignField: "code", as: "matches" })
        .unwind("$matches", { preserveNullAndEmptyArrays: true }),
    summary: (branch) =>
      branch.group({
        _id: null,
        customers: { $count: {} },
        revenue: { $sum: "$total" },
      }),
  })
```

A lookup can produce more than one matching customer. Unwinding those matches duplicates the leader's total in the detail array. The summary branch still counts each grouped customer once, so calculate revenue from that summary instead of summing expanded leader rows. The limit applies before the join, and each selected leader can still produce several detail rows.

MongoDB limits the document produced by `$facet` to 100 MB, and `$facet` cannot spill to disk. The final returned BSON document must fit within 16 MiB. An outer `limit` does not bound the arrays inside a facet. Put selective indexed filters before the facet when possible, bound each branch with its own limit, and use separate queries for large or streaming results. See [MongoDB's `$facet` limits](https://www.mongodb.com/docs/manual/reference/operator/aggregation/facet/).

## Project aggregation results

`project` selects fields from the current pipeline row and can copy a field under a new top-level name. `id` and `_id` are not interchangeable. A collection that declares `id` for stored `_id` selects or drops it with `id`. A grouped row exposes `_id` as its application field and uses that name directly. The root ID stays by default when it exists. Set its declared application name to `0` to drop it. After grouping, `customerId` below becomes an ordinary output field and the result type no longer includes `_id`.

```ts
const renamed = qualifying.project({ _id: 0, customerId: "$_id", total: 1 })
const leaders = await renamed.toArray() // { customerId: string, total: number }[]
```

Projection references read the row entering that stage, so sibling aliases cannot refer to one another. Later stages use the selected names. Whole document copies keep their inner field mappings. A later `destination.postalCode` still targets the stored `destination.postal_code`. Copying a leaf from an optional or nullable parent omits that alias when the parent is missing or null. Output aliases must have valid, non-overlapping names and cannot reuse a stored name from a field that remains selected. MongoShape validates rows against only the last stage's output shape when the query is consumed. Fields discarded by earlier stages are not checked.

## Update selected fields

`updateOne` and `updateMany` take an explicit typed filter and a nonempty update. Update paths and values use the collection definition's application names. MongoShape maps them to stored names and calls the driver directly without fetching the matching documents. The result contains numeric `matchedCount` and `modifiedCount` values.

```ts
const payment = await db.shopOrders.updateOne(
  { id: orderId, status: "open" },
  { $set: { status: "paid" } },
  { session },
)
const adjusted = await db.shopOrders.updateMany(
  { status: "paid" },
  { $inc: { amount: 5 } },
)
await db.shopOrders.updateOne({ id: orderId }, { $push: { tags: "priority" } })
await db.shopOrders.updateOne({ id: orderId }, { $addToSet: { tags: "priority" } })
```

`$set` accepts complete values for declared fields. A dotted update path may cross an optional or nullable embedded document only when the filter unconditionally requires that parent to have a value. Use `$hasValue: true` for either kind of parent, or `$ne: null` for a nullable parent. Put the condition at the top level or in `$and`. Conditions inside `$or` do not count, even if repeated in every branch. Change an existing postal code with this update.

```ts
await db.shopOrders.updateOne(
  { id: orderId, shipping: { $ne: null } },
  { $set: { "shipping.postalCode": "11527" } },
  { session },
)
```

A complete embedded value can create an absent address with `$set: { shipping: { postalCode: "11527", country: "GR" } }`.

The same parent condition is required for dotted `$unset`, `$inc`, `$push` and `$addToSet` paths. `$unset` removes optional fields, including fields with insert defaults. `$inc` applies only to required, non-nullable number or Decimal128 fields and uses the matching numeric type. `$push` appends one scalar to a required, non-nullable array of scalars, including duplicates. `$addToSet` adds one scalar only when an equal value is absent; it leaves duplicates already stored in the array intact and makes no ordering guarantee. Both array operators accept nullable elements when declared. `$addToSet` avoids adding the same value again, but it does not make a multi-document operation safe to retry after an error because earlier documents may already have changed. Array element paths are unsupported. Updates preserve fields they do not name and do not apply insert defaults. Root IDs cannot be changed. `updateOne` rejects an empty filter, while `updateMany` accepts one and can affect every document. Invalid updates fail before the driver call. An unacknowledged result fails without exposing counts, and driver errors propagate unchanged.

A multi-document update can leave some changes applied when the driver reports an error. Inspect its attached partial result, when provided, before deciding whether to retry.

Validation checks the update filter and selected changes. Existing fields outside the update can remain malformed. A later read that includes one can still fail validation.

The caller controls transaction lifetime. A typed update and direct driver writes can share the same session and be committed or aborted together.

```ts
const session = client.startSession()
try {
  session.startTransaction()
  await db.shopOrders.updateOne({ id: orderId }, { $set: { status: "paid" } }, { session })
  await nativeDb.collection("payment_audit").insertOne({ orderId }, { session })
  await session.commitTransaction()
} catch (error) {
  if (session.inTransaction()) await session.abortTransaction()
  throw error
} finally {
  await session.endSession()
}
```

Keep database work inside the `try` block and use the client and bound database before `client.close()` runs in `finally`. MongoShape rejects an inherited unacknowledged write concern (`w: 0`) before preparing an insert. An acknowledged database override or an acknowledged transaction permits the write. Typed reads use standard driver BSON promotion for that operation. A safe BSON integer can be returned as a number even when the client uses `useBigInt64`. An integer that the driver decodes as a `Long` fails number validation. Direct driver reads keep the client's configured decoding behavior.

## Delete matching documents

`deleteOne` and `deleteMany` require a typed filter and return the acknowledged deleted count. Filters use application field names and are mapped before the driver call. Both methods return `0` when nothing matches. `deleteOne` accepts only a nonempty filter and removes one matching document. `deleteMany` accepts an empty filter and removes every matching document, so `{}` targets the whole collection.

```ts
const removedCustomerOrders = await db.shopOrders.deleteMany(
  { customerId: "c1", status: "open" },
  { session },
)
const removedOne = await db.shopOrders.deleteOne({ id: orderId })
```

A condition can disappear from a filter at runtime, leaving `{}`. Callers targeting one customer must check that the customer condition is present before `deleteMany`. Otherwise, it can delete every document. An empty `deleteOne` filter fails before the driver call. Delete options support only `session`. Unacknowledged writes fail without exposing a count, and driver errors propagate unchanged.

## Insert and read an order

After binding `db` inside the `try` block above, this code narrows an untrusted request, inserts it and reads the order back by the returned ID. The `InferCollectionInput` type is included in the imports above.

`InferCollectionInput<typeof orders>` requires the ordinary fields and allows the root ID to be omitted. `insertOne` returns the supplied ID or the new ID it generated.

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

Additional scalar constructors include `boolean`, `date`, `decimal128`, `binary`, `uuid`, and `oneOf(["open", "paid"])`. BSON constructors accept the application's values from its `mongodb` package.

## Name a query row

`InferQueryRow` extracts the row from a saved find or aggregation query without executing it. It reads the final row shape after projections and aggregation stages, and a filter does not narrow fields declared in the collection.

```ts
import type { InferQueryRow } from "mongoshape"

const customers = db.shopOrders.find({}, { projection: { id: 0, customerId: 1 } })
type Customer = InferQueryRow<typeof customers> // { customerId: string }

function makeReport() {
  return db.shopOrders
    .aggregate()
    .match({ status: "paid" })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
}
type Total = InferQueryRow<ReturnType<typeof makeReport>> // { _id: string; total: number }
```

The type accepts any structural query with both asynchronous iteration and a zero-argument `toArray()` returning a promised array. Its row comes from asynchronous iteration. A promise from `findOne`, a `toArray()` promise, or a value that implements only one consumer does not qualify.

## Insert an ordered batch

`insertMany` accepts a nonempty tuple or a typed array of insert inputs. An ordinary array is checked for nonemptiness at runtime. MongoShape checks every supplied field across the batch before running any insert defaults, then prepares and validates every complete document before submitting one ordered driver call. After the driver acknowledges the write, its positional `insertedIds` are returned in input order. The input objects are not changed.

```ts
const existingId = new ObjectId()
const ids = await db.shopOrders.insertMany([
  { customerId: "c2", amount: 45 },
  { id: existingId, customerId: "c3", amount: 30 },
]) // ObjectId[]; ids[1] is existingId
```

An invalid input or insert default prevents the batch from reaching MongoDB. A driver write failure is propagated unchanged. With ordered inserts, earlier documents may already have been stored when a later document fails. A network failure can leave the outcome unknown. MongoShape does not automatically retry or roll back the batch. Inspect the driver's partial result before deciding what to do next.

## Reuse addresses and set insert defaults

An address definition can be reused for shipping and billing. Defaults apply only to inserts. A required nullable field writes `null` when omitted, while an optional field can remain absent on a full read.

```ts
import { collection, object, oneOf, string, number, objectId, type InferCollectionInput } from "mongoshape"

const address = { postalCode: string("postal_code") }
const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]).default("open"),
  shipping: object("shipping_address", address).nullable().optional().default(null),
  billing: object(address),
})
type NewOrder = InferCollectionInput<typeof orders>
const order: NewOrder = { customerId: "c1", amount: 45, billing: { postalCode: "10001" } }
```

On insert, the omitted status becomes `"open"`, shipping becomes `null`, and billing retains its required `postalCode` key. A supplied `"paid"` status or shipping value takes precedence. Reads return application field names such as `shipping.postalCode`. Direct driver calls use stored names such as `shipping_address.postal_code`. For an older order with no shipping key, the inferred full read type keeps `shipping` optional. Use `"shipping" in order` to distinguish absence from `null`.

## Adopt MongoShape in an existing shop

Start with a driver-only shop and record the direct calls it already relies on. Install the MongoShape tarball into that application while keeping its MongoDB driver installation, then rerun the direct checks and add typed operations. Keep direct calls on the application's own client and database. MongoShape leaves those resources with the application.

Consider an `orders` collection where older documents may have no `shipping_address`, and one legacy order has `amount: "45"`. Declare shipping as optional and nullable when absence is valid for old reads.

```ts
const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  status: oneOf(["open", "paid"]).default("open"),
  amount: number(),
  shipping: object("shipping_address", {
    postalCode: string("postal_code"),
  })
    .nullable()
    .optional()
    .default(null),
})
```

The shop starts with these four stored orders.

| Customer | Status | Amount | Shipping |
| --- | --- | --- | --- |
| `c2` | `open` | `45` | missing |
| `c3` | `open` | `30` | postal code `10558` |
| `c1` | `paid` | `65` | `null` |
| `c1` | `open` | `"45"` | `null` |

The explicit `null` default applies to new inserts. It does not fill missing shipping on reads or updates. A required nullable shipping declaration also writes `null` when omitted on insert. It rejects a full read of a document with no `shipping_address`. With either declaration, a valid address and explicit `null` survive full reads. The optional declaration accepts missing shipping. Both declarations reject the malformed string amount at `amount`.

Use a projection when the operation needs only fields that are known to be valid. A customer-only projection can list rows for every customer, including duplicate customer IDs, without selecting the malformed amount or any order ID. `distinct("customerId", {})` returns the three customer IDs. A postal-code projection omits its `shipping` key when the stored parent is missing or null, and distinct postal codes include only `"10558"`. Compare mapped reads with a direct driver lookup when checking a migration or stored field mapping.

After confirming payment independently, update only the legacy order's status by ID. The update matches and modifies that order without reading the amount. A direct lookup still shows the stored string. A customer-only typed read succeeds. A full read and an amount-only read fail at `amount`. MongoShape does not coerce or repair the value. Read it directly with stored field names and validate the legacy format when the application must display it.

Verify source amounts against the numeric definition before relying on report totals. Aggregation validates only its final output. MongoDB `$sum` ignores a nonnumeric amount, while `$count` still counts that order. The two paid `c1` orders with amounts `65` and `"45"` therefore report total `65` and count `2`. Filtering that result for totals of at least `100` returns no rows without a validation error. Two numeric paid orders worth `65` and `45` report `110`. A valid aggregate result does not prove that every source amount was valid.

Before relying on unrestricted full reads, check existing source data against the collection definition and make sure every writer keeps it valid. Finding every ID and checking shipping presence cannot establish that amounts are numeric. MongoDB aggregation can skip a string amount and still return a valid total. Keep shipping optional while absence is meaningful. Switch to required nullable shipping only after every order has an address or explicit `null`, and every writer stores that key. Insert defaults alone cannot establish either condition.

## Store arrays of values and documents

Array and element rules are independent. `tags` below can be omitted, set to `null`, be empty, or contain nullable string elements. Embedded address arrays keep mapped field names and apply defaults independently to each non-null element.

```ts
import { array, collection, object, objectId, string } from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  tags: array(string().nullable()).nullable().optional(),
  addresses: array(object({ postalCode: string("postal_code"), country: string().default("US") })).nullable(),
})
```

On insert, `tags` preserves omission, `null`, `[]` and values such as `[null, "sale"]`. Every address requires `postalCode`. Omitted `country` defaults to `"US"` for that element. Reads map `postal_code` back to `postalCode` and discard undeclared fields recursively.

## Filter missing and null values

Optional fields can be missing. Nullable fields can contain `null`. These filters distinguish those states.

| Filter | Matches |
| --- | --- |
| `{ note: null }` | A missing `note` or an explicit `null` note |
| `{ note: { $isNull: true } }` | An explicit `null` note |
| `{ tags: { $exists: false } }` | A missing `tags` field |
| `{ tags: { $isNull: true } }` | A `tags` field set to `null` |
| `{ tags: { $contains: null } }` | A `tags` array containing a `null` element |
| `{ tags: { $all: ["sale", "vip"], $size: 2 } }` | A `tags` array containing both values and exactly two elements |
| `{ shipping: { $hasValue: true } }` | A present, non-null `shipping` document |

An empty `tags` array does not match `$contains` or a positive `$all` condition. It does match `{ tags: { $size: 0 } }`. `{ tags: { $exists: true } }` includes an explicit `null` value. The element type must be nullable to use `$contains: null`.

Use `$elemMatch` when one embedded document in an array must satisfy every condition. Child fields use application names, including their declared stored-name mappings. The filter keeps the full matching array in the returned document. It does not select or trim the matching element. Element conditions accept direct scalar equality, `$eq`, `$ne` and ordered comparisons on supported scalar fields. They do not accept nested paths, logical keys or array operands.

Use an existing MongoDB driver `Db` as `nativeDb`.

```ts
import { array, collection, mongoshape, object, objectId, string } from "mongoshape"

const nestedBound = mongoshape(nativeDb, {
  schema: {
    orders: collection("orders", {
      id: objectId("_id"),
      note: string().nullable().optional(),
      shipping: object("shipping_address", { postalCode: string("postal_code") })
        .nullable()
        .optional(),
      tags: array(string().nullable()).nullable().optional(),
      addresses: array(
        object({ country: string(), postalCode: string("postal_code").nullable().optional() }),
      ).optional(),
    }),
  },
}).orders

const greekDelivery = {
  addresses: {
    $elemMatch: {
      country: "GR",
      postalCode: { $eq: "10558", $ne: "00000" },
    },
  },
}

const ordersWithGreekDelivery = await nestedBound.find(greekDelivery).toArray()
```

`$size` applies to any declared array and requires an integer from 0 through 2,147,483,647. `$all` applies only to scalar arrays and requires a nonempty dense list of non-null declared element values. Combine `$all` with `$size` when the exact length matters. `$contains` applies only to scalar arrays. `$elemMatch` applies only to arrays of embedded documents.

```ts
// `nestedBound` is defined in the preceding example.

void nestedBound.find({ note: null })
void nestedBound.find({ note: { $isNull: true } })
void nestedBound.find({ tags: { $exists: false } })
void nestedBound.find({ tags: { $isNull: true } })
void nestedBound.find({ tags: { $contains: null } })
void nestedBound.find({ tags: { $all: ["sale", "vip"], $size: 2 } })
void nestedBound.find({ shipping: { $hasValue: true } })

const matchingOrders = await nestedBound.find({ tags: { $contains: null } }).toArray()
```

`find` is lazy. Calling `toArray()` executes the query. These filters select stored values and do not change the inferred result shape.

## Build and test the package

Use the pnpm version pinned in `package.json` and run `pnpm install --frozen-lockfile` in the checkout. Use `pnpm typecheck` to check the source without emitting files. `pnpm build` runs that check and bundles the ESM entry point and declarations with tsdown. MongoDB stays external so the application supplies the driver.

Run `pnpm check` for Oxlint, Oxfmt and all TypeScript checks. Lint warnings fail the check. Run `pnpm lint:fix` and `pnpm format` to apply automatic fixes.

| Command | What it checks | Requires MongoDB |
| --- | --- | --- |
| `pnpm typecheck:test` | Strict checking of Vitest suites, helpers and release scripts | No |
| `pnpm typecheck:consumer` | Consumer examples and type assertions against source under NodeNext and bundler resolution | No |
| `pnpm test:unit` | Public API behavior against source, using driver doubles where needed | No |
| `pnpm test:watch` | Unit tests in watch mode | No |
| `pnpm test:integration` | Reads, writes and aggregation against MongoDB through the installed package | Yes |
| `pnpm test:package` | Installation, existing shop, compiled examples and editor diagnostics and completions | Yes |
| `pnpm test` | All three Vitest projects | Yes |

Group new tests by public feature. Put compile-time assertions in `test/consumer/*.types.ts`. The editor fixture intentionally contains errors and is checked through the installed compiler's language service.

Use an isolated MongoDB replica set for database tests. Pass a test file path to focus on one feature.

```sh
export MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0'
pnpm test:integration test/integration/aggregate/lookup.test.ts
pnpm test
```

On pull requests and pushes to `main`, GitHub Actions runs static checks, unit tests and the two database-backed suites in three independent jobs using Node 24 and MongoDB 8.0.

Vitest builds one tarball and installs the same file in a fresh application and a driver-only shop to verify the bundled declarations, peer-driver identity and runtime behavior. The fresh application and shop compile the strict consumer fixtures and run the paid-order report and BSON round trips with their own driver. The shop runs the same direct driver checks before and after installation, then the suite exercises typed lookups and reports against an isolated database. The suite removes its temporary databases and application after each run.

## Release matrix

`pnpm test:release --all` builds one tarball, records its SHA-256, installs those bytes in both applications for every row, and writes a JSON ledger to `.scratch/mongodb-odm/release-37-results.json`. The command exits nonzero when a row is missing or fails. Keep the results file with the release review and retain the tarball for reruns.

The type rows use Node 26.15.1, TypeScript 5.9.3, 6.0.3, 7.0.2 and 7.1.2, NodeNext and bundler resolution, and drivers 7.10.1 and 8.0.0. Each row compiles all consumer fixtures with the strict options above and runs the paid-order and BSON round-trip example in both applications. The runtime rows use Node 22.24.0, 24.24.0 and 26.15.1, both drivers, and MongoDB Server 8.0.40, 8.3.18 and 9.0.9. Two minimum rows use Node 22.24.0, TypeScript 5.9.2, MongoDB Server 8.0.0 and drivers 7.6.0 and 8.0.0.

Point each Node variable at an executable with the exact listed version. Point each server variable at a running replica set of the exact listed version. The runner probes both before a row starts.

```sh
export MONGOSHAPE_NODE_22_BIN=/path/to/node-22
export MONGOSHAPE_NODE_24_BIN=/path/to/node-24
export MONGOSHAPE_NODE_26_BIN=/path/to/node-26
export MONGOSHAPE_MONGO_8_0_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0'
export MONGOSHAPE_MONGO_8_3_URI='mongodb://127.0.0.1:27018/?replicaSet=rs0'
export MONGOSHAPE_MONGO_9_0_URI='mongodb://127.0.0.1:27019/?replicaSet=rs0'
export MONGOSHAPE_MONGO_8_0_MIN_URI='mongodb://127.0.0.1:27020/?replicaSet=rs0'
pnpm test:release --all
```

Run only `--types`, `--runtime` or `--minimum` while preparing the environment. To reuse an already-reviewed tarball, set `MONGOSHAPE_RELEASE_TARBALL` to its path. Set `MONGOSHAPE_RELEASE_RESULTS` to retain each attempt in a separate ledger.
