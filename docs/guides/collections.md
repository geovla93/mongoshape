# Define collections

A **collection definition** describes the fields an application expects in a MongoDB collection. A **database schema** gives those definitions names in the application. Bind the schema to a driver's `Db` to get collections you can query.

## Map application names to stored names

Save this as `shop.ts` to use the examples in the [query](queries.md), [write](writes.md), and [aggregation](aggregation.md) guides. The definitions describe a shop where every order has a status and a list of tags. If existing data varies, [check older documents first](adoption.md).

```ts
import type { Db } from "mongodb"
import { array, collection, date, mongoshape, number, object, objectId, oneOf, string } from "mongoshape"

export const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  updatedAt: date("updated_at").optional(),
  status: oneOf(["open", "paid"]).default("open"),
  tags: array(string()).default([]),
  shipping: object("shipping_address", {
    postalCode: string("postal_code"),
    country: string(),
  }).nullable().optional(),
})

export const customers = collection("customers", {
  id: objectId("_id"),
  code: string("customer_code"),
  displayName: string("display_name"),
})

export function bindShop(nativeDb: Db) {
  return mongoshape(nativeDb, { schema: { shopOrders: orders, shopCustomers: customers } })
}
```

Pass the `Db` you already use to `bindShop`. The same definitions can serve another database by calling `bindShop` again with a different `Db`.

Set `includeUndeclared` on a collection definition to use that default in every database binding. A database setting supplies the default only when a collection definition has no setting. Each call to `mongoshape` creates its own bound collections, so the same definition can use different database defaults without carrying a setting from one binding to another.

```ts
const legacyOrders = collection(
  "orders",
  { id: objectId("_id"), customerId: string("customer_id") },
)
const collectionOrders = collection(
  "orders",
  { id: objectId("_id"), customerId: string("customer_id") },
  { includeUndeclared: true },
)

const schema = { orders: legacyOrders }
const internalDb = mongoshape(nativeDb, { schema, includeUndeclared: true })
const publicDb = mongoshape(publicNativeDb, { schema, includeUndeclared: false })

const legacy = await internalDb.orders.findOne({ customerId: "c1" })
const publicOrder = await publicDb.orders.findOne({ customerId: "c1" })
const collectionOrder = await mongoshape(nativeDb, { schema: { orders: collectionOrders } })
  .orders.findOne({ customerId: "c1" })
```

Here `internalDb` includes undeclared fields and `publicDb` omits them. The third `collection` argument sets a default for every binding of that definition. A collection setting takes precedence over either database setting, and an explicit query setting takes precedence over both defaults, including `false`.

| In your application | In MongoDB |
| --- | --- |
| `db.shopOrders` | `orders` |
| `id` | `_id` |
| `customerId` | `customer_id` |
| `shipping.postalCode` | `shipping_address.postal_code` |
| `db.shopCustomers` | `customers` |

Use application field paths in typed filters, projections, and updates. Use stored names in direct driver calls. Declare a UUID root as `id: uuid("_id")` when the application calls it `id`, or `_id: uuid()` when using the stored name directly. String and ObjectId roots follow the same mapping pattern.

On a [full read that includes undeclared fields](queries.md#include-undeclared-fields), each declared application name stays reserved. For example, an order stored with both `customer_id: "c1"` and `customerId: "old"` returns only `customerId: "c1"` for that pair. If you declare `customerId: string("customer_id").optional()` and only the old spelling exists, the result omits `customerId`. Use `nativeDb.collection("orders").findOne({ customer_id: "c1" })` to inspect both spellings.

Other scalar constructors include `boolean`, `date`, `decimal128`, `binary`, and `uuid`. BSON values come from the application's `mongodb` package. Use `oneOf(["open", "paid"])` to restrict a string field to those values.

ObjectId root IDs are generated when omitted. String and UUID root IDs must be supplied by the caller on every insert. Their values remain typed as `string` and the driver's `UUID` through filters, query rows, and insert results.

For chronological paging, sort by an application timestamp and use the ID as a stable tie-breaker. This custom-ID collection maps both fields and uses typed `find` options.

```ts
import { collection, date, mongoshape, string } from "mongoshape"

const events = collection("events", {
  id: string("_id"),
  createdAt: date("created_at"),
  label: string(),
})
const eventDb = mongoshape(nativeDb, { schema: { events } })
const page = await eventDb.events.find(
  {},
  { sort: { createdAt: 1, id: 1 }, limit: 20 },
).toArray()
```

Field maps passed to `collection` and `object` must have enumerable own string keys. A non-enumerable string key throws a `TypeError` when you define the collection or embedded document.

## Distinguish insert input from a full read

```ts
import type { InferCollectionInput, InferCollectionSelect } from "mongoshape"
import { orders } from "./shop.js"

type NewOrder = InferCollectionInput<typeof orders>
type Order = InferCollectionSelect<typeof orders>

const input: NewOrder = { customerId: "c1", amount: 65 }
```

When you insert `input`, MongoShape supplies an ID, sets `status` to `"open"`, and sets `tags` to `[]`. A full read expects all three fields to exist. Use [a projection](queries.md#project-a-read) when you need only a subset.

| Field declaration | Omitted on insert | Missing on a full read | Explicit `null` |
| --- | --- | --- | --- |
| `string()` | Rejected | Rejected | Rejected |
| `string().optional()` | Absent | Allowed | Rejected |
| `string().nullable()` | Stored as `null` | Rejected | Allowed |
| `string().nullable().optional()` | Absent | Allowed | Allowed |
| `string().default("open")` | Stored as `"open"` | Rejected | Rejected |

An insert default applies when the caller omits a field. Reads and partial updates leave missing fields alone.

`InferCollectionSelect` describes the declared fields. Use [`InferQueryRow`](queries.md#name-a-query-row) for a saved find that includes undeclared fields.

## Reuse an address definition

The remaining examples each define their own collection. In this example, billing is required and shipping can be absent or `null`.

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

On insert, the omitted status becomes `"open"`, shipping becomes `null`, and billing retains its required `postalCode` key. A supplied `"paid"` status or shipping value takes precedence. Reads return application field names such as `shipping.postalCode`. Direct driver calls use stored names such as `shipping_address.postal_code`. For an older order with no shipping key, the inferred full read type keeps `shipping` optional. Check `"shipping" in found` on a returned document to distinguish absence from `null`.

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

On insert, `tags` preserves omission, `null`, `[]` and values such as `[null, "sale"]`. Every address requires `postalCode`. Omitted `country` defaults to `"US"` for that element. Reads map `postal_code` back to `postalCode`. A full read with `includeUndeclared: true` also keeps extra fields such as `addresses[0].delivery_note` under their stored names. Replacing an embedded document can remove undeclared fields you leave out.

Next, [query documents](queries.md) or [write an order](writes.md).

[All guides](../../README.md#guides)
