# Adopt MongoShape in an existing app

Start with one read on an existing MongoDB collection. Keep the driver's `Db`, use the same connection for direct calls, and compare the results before migrating other operations.

## Add a collection definition

[Check compatibility](setup.md#check-compatibility), then run `pnpm add mongoshape` in the application. Keep the existing `mongodb` installation. The examples below use your connected `Db` as `nativeDb`.

Suppose an `orders` collection has older documents without `shipping_address`. One order also has `amount: "45"`. Declare shipping as optional and nullable if both missing and explicit `null` values are valid. Keep the amount numeric so reads can flag malformed data.

```ts
import { collection, mongoshape, number, object, objectId, oneOf, string } from "mongoshape"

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

const db = mongoshape(nativeDb, { schema: { orders } })
const nativeOrders = nativeDb.collection("orders")
```

## Compare the same read through both APIs

The shop starts with these four stored orders.

| Customer | Status | Amount | Shipping |
| --- | --- | --- | --- |
| `c2` | `open` | `45` | missing |
| `c3` | `open` | `30` | postal code `10558` |
| `c1` | `paid` | `65` | `null` |
| `c1` | `open` | `"45"` | `null` |

```ts
const stored = await nativeOrders.findOne({ customer_id: "c2" })
if (stored) {
  const order = await db.orders.findOne({ id: stored._id })
  console.log(stored.customer_id, order?.customerId) // c2 c2
}
```

The insert default of `null` only applies to new orders. The existing `c2` order still has no shipping key. A required nullable field would reject that order on a full read. Both definitions accept valid addresses and explicit `null`, and both reject a string amount.

## Inspect a legacy field on one read

Suppose the `c2` order also has a stored `legacy_ref` and an internal note. [Include undeclared fields](queries.md#include-undeclared-fields) for the migration check and narrow the reference before using it.

```ts
const order = await db.orders.findOne({ customerId: "c2" }, { includeUndeclared: true })
if (order && typeof order.legacy_ref === "string") {
  console.log(order.customerId, order.legacy_ref)
}
```

Set `includeUndeclared: true` on a database binding to include extra fields in full reads. An individual query can still opt out.

```ts
const legacyDb = mongoshape(nativeDb, { schema: { orders }, includeUndeclared: true })
const legacyOrder = await legacyDb.orders.findOne({ customerId: "c2" })
const publicOrder = await legacyDb.orders.findOne(
  { customerId: "c2" },
  { includeUndeclared: false },
)
```

Each binding keeps its own default, even when two databases share the same collection definition. A collection setting overrides both defaults.

Serializing the whole order would also expose the internal note and any fields added later. For a public response, select the fields the endpoint promises.

```ts
const projectedOrder = await legacyDb.orders.findOne(
  { customerId: "c2" },
  { projection: { id: 0, customerId: 1, status: 1 } },
)
const body = JSON.stringify(projectedOrder) // {"customerId":"c2","status":"open"}
```

The [validation rules](../adr/0003-keep-validation-independent-of-undeclared-fields.md) still apply to declared fields. Both full read modes reject the `c1` order with `amount: "45"`.

## Read the fields you can trust

```ts
const rows = await db.orders.find({}, { projection: { id: 0, customerId: 1 } }).toArray()
const customers = await db.orders.distinct("customerId", {})
const postalCodes = await db.orders.distinct("shipping.postalCode", {})
```

The projection returns all four customer IDs, including the duplicate. The two `distinct` calls return three customer IDs and one postal code, `"10558"`. A projection of `shipping.postalCode` omits the shipping key when its parent is missing or null.

A projection leaves out unselected fields. To inspect the malformed order, use a direct read with stored names and validate the legacy format in the application.

## Update one field without replacing the order

Only after independently confirming payment, use the legacy order's ID to mark it paid. Here `legacyId` is the driver's `ObjectId` for the order with `amount: "45"`.

```ts
const payment = await db.orders.updateOne(
  { id: legacyId, status: "open" },
  { $set: { status: "paid" } },
)
const legacy = await nativeOrders.findOne({ _id: legacyId })
console.log(payment.modifiedCount, legacy?.amount) // 1, still the string "45"
```

A customer-only read still succeeds. A full read or an amount-only read fails at `amount`. MongoShape leaves fields outside the partial update unchanged.

## Check source data before relying on totals

After the payment update, the paid `c1` orders have amounts `65` and `"45"`.

```ts
const totals = db.orders.aggregate()
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })

const report = await totals.toArray() // [{ _id: "c1", total: 65, count: 2 }]
const qualifying = await totals.match({ total: { $gte: 100 } }).toArray() // []
```

MongoDB skips the string in `$sum` and includes the order in `$count`. MongoShape validates the final query row, so the report succeeds. If both amounts were numbers, the same customer would qualify with a total of `110`.

Use a replacement only when the endpoint intends to take ownership of the complete document. It preserves the root ID and removes omitted fields, including undeclared values. The replacement includes fields with insert defaults because defaults only apply to inserts.

```ts
const replacement = await db.orders.replaceOne(
  { id: legacyId },
  { customerId: "c1", status: "paid", amount: 45 },
)
const replacedStoredOrder = await nativeOrders.findOne({ _id: legacyId })
console.log(replacement.modifiedCount, replacedStoredOrder?.amount) // 1, number 45
```

The earlier partial update changed only status, so the legacy string amount and unnamed fields remained. This replacement stores a complete valid order and removes fields it does not name. For an upsert with a string or UUID root ID, include an equality on that ID in the filter. An ObjectId can be generated when the filter has no ID equality.


Before relying on full reads, verify existing data and check that every writer honors the collection definition. Keep shipping optional while absence is meaningful. Switch to required nullable shipping only once every order has an address or explicit `null` and every writer stores the key.

[Define collections](collections.md) · [Query documents](queries.md) · [All guides](../../README.md#guides)
