# MongoShape

MongoShape adds typed queries and runtime validation to the MongoDB Node.js driver. Define a collection once, then use your application’s field names in filters, projections, and writes. You keep your existing client, database, and sessions.

## Install

Install MongoShape alongside the MongoDB driver in your TypeScript ESM project.

```sh
pnpm add mongoshape
```

Supported `mongodb` versions are `^7.6.0` and `^8.0.0`. [Check compatibility or start a new project](docs/guides/setup.md).

## Read one field from an existing collection

Suppose `orders` stores the customer ID as `customer_id`. Pass your driver’s `Db` and an order’s `ObjectId` to this function.

```ts
import type { Db, ObjectId } from "mongodb"
import { collection, mongoshape, number, objectId, string } from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
})

export async function findOrderCustomer(nativeDb: Db, id: ObjectId) {
  const db = mongoshape(nativeDb, { schema: { orders } })
  return db.orders.findOne({ id }, { projection: { id: 0, customerId: 1 } })
}
```

TypeScript infers `{ customerId: string } | null` for the awaited result. MongoShape looks up `_id` and returns only the selected field.

| Stored order | Result |
| --- | --- |
| `customer_id: "c1"`, `amount: "45"` | `{ customerId: "c1" }` |
| `customer_id: 42` | `MongoShapeValidationError` at `customerId` |
| No matching order | `null` |

The first read succeeds because the projection leaves out `amount`. A full read would reject `"45"` because the collection definition expects a number.

## Guides

If you’re reading the installed package, [open this guide index on GitHub](https://github.com/geovla93/mongoshape#guides).

- [Adopt MongoShape in an existing app](docs/guides/adoption.md) — introduce typed reads alongside driver calls and handle legacy data.
- [Start from an empty database](docs/guides/setup.md) — install the driver, connect, and run a complete example.
- [Define collections](docs/guides/collections.md) — map field names, reuse embedded documents, and set insert defaults.
- [Query documents](docs/guides/queries.md) — filter, project, sort, page, and stream results.
- [Write documents](docs/guides/writes.md) — insert, update, and delete documents or share a transaction with the driver.
- [Build aggregation pipelines](docs/guides/aggregation.md) — group orders, join customers, and build reports with facets.

See [Contributing](CONTRIBUTING.md) to build, test, or release MongoShape.
