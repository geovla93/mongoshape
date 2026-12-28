# Start from an empty database

This walkthrough inserts one order with the MongoDB driver and reads it through MongoShape. Use a disposable development database. Each run adds one document to `mongoshape_demo.orders`.

Already have a driver connection and data? [Adopt MongoShape in an existing app](adoption.md).

## Check compatibility

| Component | Supported versions |
| --- | --- |
| Node.js | `^22.24.0`, `^24.0.0`, `^26.0.0` |
| MongoDB Node.js driver | `^7.6.0`, `^8.0.0` |
| MongoDB Server | 8.0.x, 8.3.x, 9.0.x |
| TypeScript | 5.9.x, 6.0.x, 7.0.x, 7.1.x |

MongoShape is an ESM package. Your application installs the driver and owns the client, database, and sessions. Upgrade unsupported versions before installing. Overriding a package manager warning leaves the application outside the supported range.

## Install and configure TypeScript

For a new project on Node 24, save this as `package.json` in an empty directory.

```json
{
  "type": "module",
  "private": true
}
```

```sh
pnpm add mongoshape mongodb@^8
pnpm add -D typescript@5.9.3 @types/node@^24
```

Use strict checking and include the matching Node types. Save this as `tsconfig.json`.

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
    "types": ["node"],
    "outDir": "dist"
  }
}
```

For bundlers, pair `module: "ESNext"` with `moduleResolution: "bundler"`.

## Insert an order and read it back

Save this as `demo.ts`. The driver writes the stored field names. The collection definition maps them to the application names used in the filter and the returned document.

```ts
import { MongoClient, ObjectId } from "mongodb"
import { collection, mongoshape, number, objectId, string, MongoShapeValidationError } from "mongoshape"

const uri = process.env.MONGODB_URI
if (!uri) throw new Error("Set MONGODB_URI to your development database connection string")

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
})

const client = new MongoClient(uri)
try {
  await client.connect()
  const nativeDb = client.db("mongoshape_demo")
  const db = mongoshape(nativeDb, { schema: { orders } })
  const id = new ObjectId()

  await nativeDb.collection("orders").insertOne({ _id: id, customer_id: "c1", amount: 65 })

  const order = await db.orders.findOne({ id })
  if (order === null) {
    console.log("Order not found")
  } else {
    console.log(order.customerId, order.amount)
  }
} catch (error) {
  if (error instanceof MongoShapeValidationError) {
    console.error(error.operation, error.phase, error.path, error.reason, error.expected, error.actual)
  }
  throw error
} finally {
  await client.close()
}
```

## Run the example

Use a running MongoDB server. Replace the local URI if your server runs elsewhere.

```sh
export MONGODB_URI='mongodb://127.0.0.1:27017'
pnpm exec tsc
node dist/demo.js
```

Expect `c1 65`. To see runtime validation, change the driver insert to store `amount: "65"`, then compile and run again. The full read fails at `amount` because the stored value is a string. The application still closes its client in `finally`.

Next, [define a shop schema](collections.md) or [compare typed reads with direct driver calls](adoption.md).

[All guides](../../README.md#guides)
