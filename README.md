# MongoShape

MongoShape provides typed collection definitions and validated reads for MongoDB applications. It is an ESM package. The application owns its MongoDB client, database and session, and MongoShape uses the application's MongoDB driver installation.

## Install

For a fresh application, install MongoShape with MongoDB 8:

```sh
npm install mongoshape mongodb@^8
```

An existing application can add `npm install mongoshape` when its driver is supported. MongoShape declares MongoDB as a peer dependency, so the existing application retains its driver installation. Supported Node versions are `^22.24.0 || ^24.0.0 || ^26.0.0`; supported MongoDB driver versions are `^7.6.0 || ^8.0.0`. Upgrade an unsupported Node or driver version before installing. Overriding an engine or peer conflict is outside the support range.

Use a supported TypeScript release (5.9.x, 6.0.x, 7.0.x or 7.1.x), matching `@types/node` for the Node major in use, and these compiler settings:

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

For bundler resolution, pair `module: "ESNext"` with `moduleResolution: "bundler"`. Include the application’s `@types/node` package and keep declaration checking enabled (`skipLibCheck: false`).

## Find an order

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
  // { id: ObjectId; customerId: string; amount: number } | null
  const missing = await db.shopOrders.findOne({ id: new ObjectId() }) // null
} finally {
  await client.close()
}
```

`shopOrders` is the application’s bound collection name and targets stored collection `orders`. Filters and results use application field names; direct driver calls use stored names such as `_id` and `customer_id`. Pass a session as the optional final options argument to `findOne`.

A malformed input or returned document throws `MongoShapeValidationError`, which can be identified with `instanceof`. It reports the operation, phase, application path, reason, expected type and actual kind (plus a stored path when it differs). For example:

```ts
import { MongoShapeValidationError } from "mongoshape"

try {
  await db.shopOrders.findOne({ id: orderId })
} catch (error) {
  if (error instanceof MongoShapeValidationError) {
    console.error(error.operation, error.phase, error.path, error.reason, error.expected, error.actual)
  } else {
    throw error
  }
}
```

## Verify the package

Set `MONGODB_URI` to an isolated MongoDB replica set, then run:

```sh
MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0' npm test
```

The test builds and packs the package, installs that tarball in a fresh temporary ESM application with MongoDB 8, TypeScript 5.9 and matching Node types, compiles the consumer under strict settings, runs its emitted example and acceptance checks, checks package ranges and confirms a single application driver. Temporary app files are removed after the run.
