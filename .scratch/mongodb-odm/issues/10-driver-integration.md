# How should applications use the MongoDB driver alongside the library?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 02, 05, 09
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

How does an application bind definitions to a database, execute operations and use driver functionality beyond the typed surface?

Consider an application that owns its client and session, another that starts from a connection string, and a query that needs a driver-only option. Decide who controls the connection lifetime, when a result is materialized or streamed, and what type guarantees survive a handoff to the driver.

How should a typed write handle an application client that requests unacknowledged writes by default? Show how callers can rely on acknowledged results and recognize a driver error after part of an ordered insert has succeeded.

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [Where do the MongoDB driver's types stop?](02-driver-types.md)
- [Which environments must the npm package support?](05-compatibility.md)
- [Which read and write operations belong in the first release?](09-operation-coverage.md)

## Answer

Bind the whole database schema to an application-owned driver `Db`. The application keeps its `MongoClient`, connection pool, database and sessions. MongoShape owns the cursors it opens for typed reads.

### From a connection string or an existing database

Use the definitions from [How should developers declare a collection?](08-collection-definition.md).

```ts
import { MongoClient } from "mongodb"
import { mongoshape } from "mongoshape"
import { orders, customers } from "./collections.js"

const schema = { shopOrders: orders, customers }

async function listOrders(uri: string) {
  const client = new MongoClient(uri)
  try {
    const nativeDb = client.db("shop")
    const db = mongoshape(nativeDb, { schema })
    const rows = await db.shopOrders.find().toArray()
    return rows
  } finally {
    await client.close()
  }
}
```

An application that already has `nativeDb` starts at `mongoshape(nativeDb, { schema })` and keeps its existing shutdown logic. Binding is synchronous and performs no database I/O. MongoShape provides no URI helper. Bind the same schema to another database independently.

- Infer the bound collections from the schema keys. Here `db.shopOrders` targets the stored collection `orders`, and `rows` has type `InferCollectionSelect<typeof orders>[]`. Accessing `db.orders` fails to compile.
- Accept only collection definitions. Reject `{ shopOrders: orders, address }` when `address` is a field map. Reject two entries targeting the same stored collection name, even under different keys. Check visible mistakes in TypeScript and throw at binding for any invalid schema. Use separate bindings for different interpretations of the same collection.

### Execution and validation

| Operation | When work starts | What the caller gets |
| --- | --- | --- |
| `find` and aggregation | Capture and validate inputs as the query is built. Invalid inputs throw synchronously. Database work starts on consumption. | A lazy query with `toArray()` and async iteration. |
| `findOne`, `countDocuments`, `distinct` and all typed writes | Start when called. Failures reject the promise. | A promise of the operation's result, including an array for `distinct`. |

Use `await query.toArray()` to collect rows or `for await (const row of query)` to read incrementally. Each use opens a fresh [driver cursor](https://www.mongodb.com/docs/drivers/node/current/crud/query/cursor/) and can observe new data. Mutating the original filter, projection or pipeline values cannot change a query already built. Close each cursor on exhaustion, failure or early exit, including `break`.

Validate each row before exposing it. If the third order has a string amount, a full read with `toArray()` rejects without returning an array. Iteration yields two orders, then throws before yielding the third. Both report the same result validation failure. See [When should the library validate data?](07-runtime-validation.md).

Use standard driver BSON decoding for typed operations, scoped to the bound collections. Leave the application's handles unchanged. For example, with `useBigInt64` enabled on the client, the driver can return `45n` directly while the typed read decodes the same BSON integer as `45`. A value that still decodes as a `Long` fails a `number` field check. Never coerce it.

### Sessions and direct driver access

Every typed operation accepts an explicit `ClientSession` from the same client. Pass that session through unchanged. The application starts and ends sessions and controls [transactions](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/). For example, inside a transaction, await a typed order update, then write an audit entry through `nativeDb.collection("audit")` with the same session. Execute sequentially and finish consuming lazy reads inside the transaction. The session's state at execution governs the operation. MongoShape adds no automatic transaction or retry loop.

Only `session` passes through as a driver option. Keep the supported typed options such as sort and limit. Reject unsupported options in TypeScript when visible and at runtime before sending the operation. For a driver-only option such as an index hint, use the application's handle directly. This example assumes the index exists.

```ts
const rawRows = await nativeDb.collection("orders")
  .find({ customer_id: "c1" }, { hint: { customer_id: 1 } })
  .toArray()
```

Direct calls use stored names and the driver's own types. MongoShape supplies no mapping, insert defaults, inferred application result or validation on that path. See [Where do the MongoDB driver's types stop?](02-driver-types.md).

### Acknowledged writes

1. Outside a transaction, check the effective [write concern](https://www.mongodb.com/docs/manual/reference/write-concern/) before running defaults or sending a write. An inherited `w: 0` causes a MongoShape input validation error. Reads remain available. The application can bind the same schema to `client.db("shop", { writeConcern: { w: "majority" } })`.
2. Inside an active transaction, the transaction's write concern governs. An acknowledged transaction can use the original binding even when the client defaults to `w: 0`. Set write concern on the transaction. A successful operation remains provisional until commit.
3. Return IDs or counts only after an acknowledged result. If the driver unexpectedly returns `acknowledged: false`, fail in the result phase. Return no IDs or counts and make no claim about rollback.

### An ordered insert fails partway through

Propagate the original driver error, preserving its identity and any partial result. For three valid inputs outside a transaction, suppose the first insert succeeds and the second conflicts with a unique key. The [ordered batch stops](https://www.mongodb.com/docs/drivers/node/current/crud/bulk-write/) before the third. The caller can inspect the first write error and its original input index.

```ts
import { MongoBulkWriteError } from "mongodb"

function reportDuplicate(error: unknown) {
  if (!(error instanceof MongoBulkWriteError)) throw error
  const failure = error.result.getWriteErrorAt(0)
  if (failure?.code !== 11000) throw error
  return { failedIndex: failure.index, insertedCount: error.result.insertedCount }
}
```

For this [duplicate key](https://www.mongodb.com/docs/manual/reference/error-codes/) the result is `{ failedIndex: 1, insertedCount: 1 }`. A validation failure while preparing the same batch would prevent all three inserts. A network error can leave the outcome unknown. Never infer rollback or replay the batch from a rejection alone.

## Comments

**First round** — The developer chose an application-owned `Db`, even when starting with a URI. Accept an explicit session per operation. The application owns the transaction. Support both validated arrays and async iteration for `find` and aggregation.

Use the driver directly for unsupported options, with stored field names and the driver's own guarantees. Reject an unacknowledged write before sending it. Preserve the original driver error and any partial result if an ordered insert fails.

**Second round** — The developer chose a Drizzle-style database instance that binds the whole database schema at once and exposes collections as properties such as `db.shopOrders`. Use standard BSON decoding on typed operations. Pass through only the driver session.

Each `toArray()` or async iteration starts a fresh execution and owns its cursor. Other operations return promises. Check the effective write concern before defaults. An unacknowledged setting fails in the input phase. An unexpected unacknowledged result fails in the result phase. Transactional success remains provisional until commit.

**Resolved** — The developer confirmed `mongoshape(nativeDb, { schema })`, schema checks, captured query values, live sessions, validation timing and the driver contract above.

**Checks** — On Node 24.18.0, driver 7.6.0 and 8.0.0 both inherited numeric zero from a URI and normalized a string zero. Both accepted an explicit database override, rejected starting a transaction with inherited zero and accepted a transaction with explicit majority write concern. Local BSON round trips verified scoped decoding of 45 and 9007199254740993. TypeScript 5.9.3 checked driver calls and error inspection against both versions under the [agreed compiler settings](05-compatibility.md). The binding and query examples used stand-in declarations. No MongoShape implementation or live database was involved.
