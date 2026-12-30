# Build aggregation pipelines

Start with the [shop schema](collections.md) and your driver `Db` as `nativeDb`. The examples share this setup. Each stage determines which fields the next stage can use.

```ts
import type { InferCollectionSelect, InferQueryRow } from "mongoshape"
import { collection, mongoshape, string, uuid } from "mongoshape"
import { bindShop, customers } from "./shop.js"

const db = bindShop(nativeDb)
```

- [Group paid orders](#group-paid-orders) and [calculate totals and averages](#calculate-totals-and-averages)
- [Group by multiple fields](#group-by-multiple-fields)
- [Sort and page a report](#sort-and-page-a-report)
- [Project aggregation results](#project-aggregation-results)
- [Unwind array elements](#unwind-array-elements)
- [Join matching collections](#join-matching-collections)
- [Build reports with facets](#build-reports-with-facets)

## Group paid orders

Call `aggregate()` to start a pipeline. Put `session`, `maxTimeMS`, `hint`, `collation`, `batchSize` or `allowDiskUse` on the parent call. `maxTimeMS` is an integer from 0 to 2147483647. Positive batch sizes are forwarded on the aggregate command and subsequent `getMore` commands. Zero is passed through cursor options to ask MongoDB for an initially empty batch. A key document hint uses source collection field names and is mapped before the command, even when later stages change the row shape. A literal index name passes through unchanged. Options are captured when the lazy query is created and reused for each execution. Pipeline branches do not get independent command options. Filters and group references use application names. MongoShape maps them to stored names before the driver call. The group replaces the order shape with its `_id` key and accumulator fields, so the next filter can use `total` but cannot use `status` or `amount`.

```ts
const totals = db.shopOrders.aggregate({ batchSize: 100, maxTimeMS: 5000 })
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })

const qualifying = totals.match({ total: { $gte: 100 } })
const rows = await qualifying.toArray() // { _id: string, total: number }[]
```

The saved pipeline is lazy. Each `toArray()` call or `for await` loop runs it with a fresh cursor, forwards its session and validates only the final rows before exposing them. Breaking from async iteration closes the cursor. Stage arguments are checked synchronously and captured when each method is called. A numeric `$sum` ignores missing, null and nonnumeric stored values, so a valid returned total does not prove that every source amount was valid.

## Calculate totals and averages

Group by a scalar field reference or use `null` to combine all incoming rows. If the field or a parent is optional or nullable, missing and null values share a group with `_id: null`. `$count: {}` counts every row, including those skipped by `$sum`. A Decimal128 sum requires the field and all its parents to be required and non-nullable. JavaScript numbers cannot represent every integer above `Number.MAX_SAFE_INTEGER` exactly, and floating-point sums can round. MongoShape rejects a returned BSON `Long` for numeric totals or counts, and rejects a plain number such as `0` when a Decimal128 result is expected.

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

Calculate the range of those per-customer totals with another group.

```ts
const range = qualifying.group({
  _id: null,
  low: { $min: "$total" },
  high: { $max: "$total" },
})
```

`$avg` accepts numeric and Decimal128 field references and preserves the operand's result kind. Its result is nullable when the referenced field or a parent can be missing or null. MongoDB ignores missing, null and nonnumeric values for `$avg`, while `$count` still counts those rows. For example, the number `65` and the string `"45"` produce an average of `65` and a count of `2`. [Check legacy data](adoption.md#check-source-data-before-relying-on-totals) before relying on averages.

```ts
const averages = db.shopOrders.aggregate()
  .match({ status: "paid" })
  .group({
    _id: "$customerId",
    mean: { $avg: "$amount" },
    orders: { $count: {} },
  })
```

## Group by multiple fields

Use a flat object under `_id` to group by multiple named scalar components. Every referenced field and embedded parent must be required and non-nullable on every incoming alternative. Component names are literal in the resulting embedded key, and each reference still resolves through the collection's field mapping.

```ts
const byCustomerAndStatus = db.shopOrders.aggregate().group({
  _id: { customer: "$customerId", state: "$status" },
  total: { $sum: "$amount" },
  orders: { $count: {} },
})
// { _id: { customer: string, state: "open" | "paid" }, total: number, orders: number }[]
```

Each component stays available by its key name. Use it in a filter, sort, projection, or another group.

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

## Sort and page a report

Use `sort` for one to 32 distinct current scalar paths, with each direction set to `1` or `-1`. `skip` accepts a nonnegative safe integer and `limit` a positive safe integer. Paging works with or without a sort. Supply a unique tie-breaker for predictable pages. Each stage returns a new pipeline branch. The same saved totals can feed both reports.

```ts
const leaders = totals
  .sort({ total: -1, _id: 1 })
  .limit(10)
  .project({ _id: 0, customerId: "$_id", total: 1 })
const laterPage = totals.sort({ total: -1, _id: 1 }).skip(10).limit(10)
```

Selections of declared fields keep their field name mappings through a projection. A new alias such as `customerId` uses its literal output name in later sorts.

## Project aggregation results

`project` selects fields from the current pipeline row and can copy a field under a new top-level name. Use the ID field name for the current stage. The shop collection declares `id` for stored `_id`, so a projection on orders uses `id`. After grouping, the group key is called `_id`.

A projection keeps the root ID by default. This example copies the group key to `customerId` and sets `_id: 0` to drop the original key.

```ts
const renamed = qualifying.project({ _id: 0, customerId: "$_id", total: 1 })
const qualifyingCustomers = await renamed.toArray() // { customerId: string, total: number }[]
```

Projection references read the row entering that stage, so sibling aliases cannot refer to one another. Later stages use the selected names. Whole document copies keep their inner field mappings. A later `destination.postalCode` still targets the stored `destination.postal_code`. Copying a leaf from an optional or nullable parent omits that alias when the parent is missing or null. Output aliases must have valid, non-overlapping names and cannot reuse a stored name from a field that remains selected. MongoShape validates rows against only the last stage's output shape when the query is consumed. Fields discarded by earlier stages are not checked.

## Unwind array elements

`unwind` emits one row for each array occurrence. Repeated values remain repeated. The default drops documents whose array is missing, null or empty. Set `preserveNullAndEmptyArrays: true` to retain those documents. Missing and empty arrays produce a row without that field, while an explicit null remains null. A nullable array element remains nullable in either mode.

```ts
const tagOccurrences = db.shopOrders.aggregate().unwind("$tags")
const allTagParents = db.shopOrders.aggregate().unwind("$tags", {
  preserveNullAndEmptyArrays: true,
})
```

The first query's `tags` field is one element per row. In the preserved query it is optional because MongoDB can emit a parent with no `tags` field. The shop schema declares `tags` as an array of strings with an empty array as its insert default. Both queries keep the field's declared element nullability. Later stages can match or group using the resulting shape.

## Join matching collections

Use `lookup` to add every matching full document from a collection in the same database binding. The local field comes from the current query row. The foreign field comes from the selected collection definition. Both fields must be required, non-nullable, and have the same kind. Supported kinds are strings, ObjectIds, and UUIDs.

```ts
const enrichedOrders = db.shopOrders.aggregate().lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "matches",
})
type EnrichedOrder = InferQueryRow<typeof enrichedOrders>
type Customer = InferCollectionSelect<typeof customers>
// EnrichedOrder["matches"] is Customer[]
```

UUID root IDs can join directly by equality.

```ts
const uuidOrders = collection("uuid_orders", {
  id: uuid("_id"),
  productId: uuid("product_id"),
  label: string(),
})
const uuidProducts = collection("uuid_products", { id: uuid("_id"), name: string() })
const uuidDb = mongoshape(nativeDb, { schema: { uuidOrders, uuidProducts } })
const ordersWithProducts = uuidDb.uuidOrders.aggregate().lookup({
  from: "uuidProducts",
  localField: "productId",
  foreignField: "id",
  as: "products",
})
const ordersWithProductRows = await ordersWithProducts.toArray()
// Each order's UUID productId matches the product UUID id.
```

MongoShape maps application names to stored names in one `$lookup` stage. A row with no matches keeps an empty `matches` array. Multiple matches stay separate and their order is unspecified. The query keeps its parent cursor and session and performs no secondary reads.

Create a foreign key index in MongoDB when the collection size and query pattern call for it. MongoShape leaves index management to the application. MongoDB can match missing keys in malformed stored data. Validation checks the final rows when the application consumes them.

A projection can rename the local field, and a group can make it the string `_id`. Later stages refer to that new name. Use `$elemMatch` to filter by a matching customer. If later stages need one row per customer, follow the join with `unwind("$matches")`.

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

## Build reports with facets

Use `facet` to run a nonempty set of named, independent pipeline branches over the same incoming rows in one aggregate command. This example continues the `totals` pipeline from [Group paid orders](#group-paid-orders). Each callback receives the current row shape and can use `match`, `group`, `sort`, `skip`, `limit`, `project`, `lookup` and `unwind`. It must return a staged branch. Branches cannot execute their own cursors or sessions, and the original pipeline remains reusable.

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

const reports = await report.toArray()
// [{ leaders: { customerId: string, total: number }[],
//    summary: { _id: null, customers: number, revenue: number }[] }]
```

A facet replaces the input row, including its root ID. Each alias is a required mutable array of that branch's final rows. With no input rows, MongoDB still returns one document whose arrays are empty. A projection after the facet can keep, rename or discard those arrays.

A detail branch can join and unwind rows while a sibling summary continues to count customers and revenue from the original facet input. Keep the summary independent of the expanded detail rows.

```ts
const joinedReport = db.shopOrders
  .aggregate()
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

[Query documents](queries.md) · [All guides](../../README.md#guides)
