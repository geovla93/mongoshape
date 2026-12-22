# MongoShape

MongoShape provides typed collection definitions and validated reads for MongoDB applications.

## Install

For a new application, install MongoShape with MongoDB 8: `npm install mongoshape mongodb@^8`. An existing application with a compatible MongoDB Node.js driver can add `npm install mongoshape`; MongoShape declares that driver as a peer dependency so the application keeps one driver installation. Supported Node versions are `^22.24.0 || ^24.0.0 || ^26.0.0`; supported driver versions are `^7.6.0 || ^8.0.0`. Upgrade Node or the driver to a supported version before installing if your package manager reports an incompatible peer or engine. Do not override that mismatch for a supported installation.

Use TypeScript 5.9 or newer with `target: ES2022`, `module` and `moduleResolution` set to `NodeNext` (or `ESNext` and `bundler`), and `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` enabled. Include `node` in `types` and keep `skipLibCheck` disabled to check the package declarations.

## First lookup

```ts
import { MongoClient, ObjectId } from "mongodb"
import { collection, mongoshape, number, objectId, string } from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number()
})
const client = new MongoClient(process.env.MONGODB_URI!)
await client.connect()
try {
  const nativeDb = client.db("shop")
  const db = mongoshape(nativeDb, { schema: { shopOrders: orders } })
  const orderId = new ObjectId()
  await nativeDb.collection("orders").insertOne({ _id: orderId, customer_id: "c1", amount: 65 })
  const found = await db.shopOrders.findOne({ id: orderId })
  // found: { id: ObjectId; customerId: string; amount: number } | null
  const missing = await db.shopOrders.findOne({ id: new ObjectId() }) // null
} finally {
  await client.close()
}
```

The application owns the client, database and session. The schema key `shopOrders` is the bound collection name in application code; its collection definition targets stored collection `orders`. Field names in filters and returned documents use application names. Direct driver calls use stored names such as `_id` and `customer_id`.
