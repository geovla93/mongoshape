# Query documents

Use the [shop schema](collections.md) with an existing driver `Db` named `nativeDb`. The examples use `db.shopOrders` for the stored `orders` collection.

```ts
import { bindShop } from "./shop.js"

const db = bindShop(nativeDb)
const order = await db.shopOrders.findOne({ customerId: "c1" })
```

`findOne` returns one validated document or `null`. A full read checks every required field. A [projection](#project-a-read) limits the fields you receive and the fields MongoShape validates.

- [Save and consume a find](#save-and-consume-a-find) or [share a driver session](#share-a-driver-session)
- [Include undeclared fields](#include-undeclared-fields)
- [Project a read](#project-a-read) or [sort and page results](#sort-and-page-a-read)
- [Count matches and list distinct values](#count-matches-and-list-distinct-values)
- [Name a query row](#name-a-query-row)
- [Filter missing and null values](#filter-missing-and-null-values) and [match array elements](#match-array-elements)

## Save and consume a find

`find()` returns a lazy query. Consume it as a validated array or stream it with `for await`. Each consumption runs the captured filter again with a fresh driver cursor, so a saved query can see documents inserted after it was created. Breaking out of iteration closes that cursor.

```ts
const customerOrders = db.shopOrders.find({ customerId: "c1" })
const rows = await customerOrders.toArray()
for await (const row of customerOrders) {
  console.log(row.customerId, row.amount)
  break
}
```

A malformed row rejects `toArray()` as a whole. Async iteration can yield earlier valid rows before it rejects.

## Share a driver session

Start the session on the client that owns `nativeDb`. MongoShape forwards it to each execution. Consume saved queries before ending the session.

```ts
const session = client.startSession()
try {
  const found = await db.shopOrders.findOne({ customerId: "c1" }, { session })
  const paid = db.shopOrders.find({ status: "paid" }, { session })
  console.log(found?.amount, await paid.toArray())
} finally {
  await session.endSession()
}
```

Typed reads use standard driver BSON promotion for that operation. A safe BSON integer can be returned as a number even when the client uses `useBigInt64`. An integer that the driver decodes as a `Long` fails number validation. Direct driver reads keep the client’s configured decoding behavior.

## Include undeclared fields

Full reads omit [undeclared fields](../../GLOSSARY.md) by default. Pass `includeUndeclared: true` to `findOne` or `find` to keep them on the returned document, including inside embedded documents and array elements. You can also set this default on a collection definition or on the database binding. The query option wins first, then the collection definition, then the database binding, then `false`. A supplied `false` overrides an inherited `true`. MongoShape still validates every declared field. A missing required field or a string in a numeric field still fails the read.

```ts
const recent = db.shopOrders.find(
  { customerId: "c1" },
  { includeUndeclared: true, sort: { id: -1 }, limit: 10 },
)
for await (const order of recent) {
  if (typeof order.legacy_ref === "string") {
    console.log(order.customerId, order.legacy_ref.toUpperCase())
  }
}
```

The query captures the effective option when you create it. Both `toArray()` and async iteration use it on every execution. Literal `true` enables undeclared fields and gives additional string keys the type `unknown`, so narrow each value before use. A typo can also resolve to `unknown`. When the effective value is `false`, including an omitted option that inherits `false`, or the setting is a runtime `boolean`, TypeScript exposes only declared keys.

For a database-wide default, pass the setting when you bind the schema. A collection definition can set its own default for every database that uses it.

```ts
import { mongoshape } from "mongoshape"
import { orders } from "./shop.js"

const internalDb = mongoshape(nativeDb, { schema: { orders }, includeUndeclared: true })
const internalRows = internalDb.orders.find({})
const publicRows = internalDb.orders.find({}, { includeUndeclared: false })
```

A projection always returns its projected shape, regardless of inherited defaults. [Combining a projection with `includeUndeclared: true`](#project-a-read) is rejected.

Use the [stored name](collections.md#map-application-names-to-stored-names) for each undeclared field. Filters and writes still require declared application names. Aggregation pipelines always keep their own query row shape.

## Project a read

Pass a MongoDB inclusion or exclusion projection in the read options. MongoDB includes the ID by default. An ID-only inclusion such as `{ id: 1 }` returns only the ID, while `{ id: 1, amount: 0 }` keeps the other fields and excludes `amount`. Arrays are selected whole. The returned type contains only the selected fields, and result validation checks those fields before returning a row. A projection must select at least one path. An empty projection is rejected so its type cannot be mistaken for a full read.

```ts
const customerRows = await db.shopOrders
  .find({}, { projection: { id: 0, customerId: 1 } })
  .toArray() // { customerId: string }[]

const withoutAmount = await db.shopOrders.findOne({}, { projection: { amount: 0 } })
// Includes id, customerId, status, tags and any shipping field, or null if no order matches.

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

Both `find` and `findOne` accept a sort with 1 to 32 declared scalar field paths. Sort keys use application names and keep the caller's order. Sort fields do not become part of the projected result. A direction of `1` sorts ascending and `-1` sorts descending. Only `find` accepts `skip`, `limit` and `batchSize`. Skip and batch size are nonnegative integers, and limit is positive. Both reads accept `maxTimeMS`, `hint` and `collation`. `allowDiskUse` is available only with a sort that may need disk space. `maxTimeMS` is an integer from 0 to 2147483647. A hint can be a literal index name or a nonempty key document using declared fields, including arrays and embedded documents. Key documents are mapped to stored names. Invalid and unsupported combinations fail before the driver call.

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

const diskBackedPage = await db.shopOrders.find(
  { status: "open" },
  { sort: { amount: -1 }, allowDiskUse: true, batchSize: 50 },
).toArray()
```

MongoShape maps each sort path to its stored field name and adds no implicit tie-breaker. Include a unique field such as `id` when stable order among ties matters. Invalid sort paths, directions, sort widths and page sizes fail before the driver is called.

## Count matches and list distinct values

Counts and distinct scalar values use their own filter across the full selection. They do not inherit `find` paging options. Paths and filters use application names, and MongoShape maps them before calling the driver.

Both operations accept `maxTimeMS`, `hint` and `collation`. Count also accepts `allowDiskUse`, but distinct does not. Key document hints use application field names and are mapped to stored names. Literal index names pass through unchanged.

```ts
const paidCount = await db.shopOrders.countDocuments({ status: "paid" })
const paidCustomerIds = await db.shopOrders.distinct("customerId", { status: "paid" })
const postalCodes = await db.shopOrders.distinct("shipping.postalCode", {})
```

`countDocuments` returns a number and returns `0` when nothing matches. `distinct` returns each validated scalar value once and returns `[]` when nothing matches. Missing paths and missing or null parents contribute no postal code. A nullable postal-code leaf can contribute `null`. Results never contain `undefined`. Array and embedded-document paths, paths through arrays and unsupported options are rejected before the driver call. If any returned scalar has the wrong type, the whole distinct operation rejects with a `MongoShapeValidationError` for that path.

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

## Filter missing and null values

Optional fields can be missing. Nullable fields can contain `null`. These filters use the separate collection definition below, where `tags` and its elements can both be null.

| Filter | Matches |
| --- | --- |
| `{ note: null }` | A missing `note` or an explicit `null` note |
| `{ note: { $isNull: true } }` | An explicit `null` note |
| `{ tags: { $exists: false } }` | A missing `tags` field |
| `{ tags: { $isNull: true } }` | A `tags` field set to `null` |
| `{ tags: { $contains: null } }` | A `tags` array containing a `null` element |
| `{ tags: { $in: ["sale", "vip"] } }` | A `tags` array containing at least one listed value |
| `{ tags: { $in: [null] } }` | A null or missing `tags` field, or an array containing a null element |
| `{ tags: { $nin: ["sale"] } }` | A `tags` array with no listed value, or a missing or null `tags` field |
| `{ tags: { $all: ["sale", "vip"], $size: 2 } }` | A `tags` array containing both values and exactly two elements |
| `{ shipping: { $hasValue: true } }` | A present, non-null `shipping` document |

An empty `tags` array does not match `$contains` or a positive `$all` condition. It does match `{ tags: { $size: 0 } }`. `{ tags: { $exists: true } }` includes an explicit `null` value. The element type must be nullable to use `$contains: null`.

Number, Decimal128, date, ObjectId, string, and `oneOf` fields support ordered comparisons. On string and `oneOf` fields, `$regex` accepts a string pattern and `$options` accepts MongoDB regex flags. `$not` negates a scalar field condition and `$nor` matches documents for which every listed filter fails. MongoDB applies its normal missing and null rules to negations: `$not: { $eq: null }` excludes both explicit null and a missing field, while `$not: { $isNull: true }` excludes only explicit null.

```ts
import { ObjectId } from "mongodb"

const lastSeenId = new ObjectId("000000000000000000000001")
const ordersInIdRange = db.shopOrders.find(
  { id: { $gt: lastSeenId } },
  { sort: { id: 1 }, limit: 50 },
)
const matchingCustomers = db.shopOrders.find({ customerId: { $regex: "^c", $options: "i" } })
const withoutCustomer = db.shopOrders.find({ customerId: { $not: { $eq: "c1" } } })
const nonPaid = db.shopOrders.find({ $nor: [{ status: "paid" }] })
```

For chronological paging, use a timestamp range and sort by the timestamp followed by the ID as a tie-breaker. ObjectIds can arrive out of time order, so an ID-only range does not guarantee chronological pages.

Negated conditions do not establish that an optional or nullable embedded parent exists for a nested update. Add a direct positive parent condition such as `{ shipping: { $hasValue: true } }` when an update targets `shipping.postalCode`.

## Match array elements

Use `$elemMatch` when one embedded document in an array must satisfy every condition. The query below requires a Greek address with postal code `10558`. An order with just two addresses, one in Greece with postal code `11527` and one in the US with postal code `10558`, fails the filter. Matching orders retain their full array of addresses.

Child fields use application names, including dotted paths through embedded child documents. Element conditions accept scalar equality, `$eq`, `$ne`, `$in`, `$nin`, ordered comparisons, `$exists`, `$not`, and string `$regex` with `$options` on supported scalar fields. Membership values follow the declared element nullability. On an array field, `{ $in: [null] }` can also match a missing or null array field. Inside `$elemMatch`, `{ $in: [null] }` matches only an actual null element. Use the latter when missing or null array fields must not count. Use `$and`, `$or`, and `$nor` to combine child conditions while keeping them on the same array element.

For a scalar array, `$elemMatch` can combine comparison bounds on one value. An array containing 75 and 95 does not match `{ $elemMatch: { $gte: 80, $lt: 90 } }` because neither value satisfies both bounds.

Use the same driver `Db` as `nativeDb`.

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
const matchingLabels = nestedBound.find({ tags: { $in: ["sale", "vip"] } })
const withoutLabels = nestedBound.find({ tags: { $nin: ["sale"] } })
const ordersWithMidrangeTags = nestedBound.find({ tags: { $elemMatch: { $gte: "m", $lt: "z" } } })
const deliveryOrPickup = nestedBound.find({
  addresses: {
    $elemMatch: {
      $or: [{ country: "GR" }, { postalCode: { $in: ["10558", "11527"] } }],
    },
  },
})
```

`$size` applies to any declared array and requires an integer from 0 through 2,147,483,647. `$all` applies only to scalar arrays and requires a nonempty dense list of non-null declared element values. Combine `$all` with `$size` when the exact length matters. `$contains`, `$in`, and `$nin` apply only to scalar arrays. `$elemMatch` applies to scalar arrays and arrays of embedded documents. Membership values are checked against the declared element kind.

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

`find` is lazy. Calling `toArray()` executes the query. These filters select stored values and leave the inferred result shape unchanged.

[Write documents](writes.md) · [Build aggregation pipelines](aggregation.md) · [All guides](../../README.md#guides)
