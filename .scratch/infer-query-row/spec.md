# Name a saved query’s row

[Plan 010](../../plans/010-infer-query-row.md) · P1 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

A service can name a row from a saved find or report without executing the query or copying the document definition.

```ts
import type { InferQueryRow } from "mongoshape"

const customers = db.shopOrders.find({}, { projection: { id: 0, customerId: 1 } })
type Customer = InferQueryRow<typeof customers> // { customerId: string }

function makeReport() {
  return db.shopOrders.aggregate().match({ status: "paid" })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
}
type Total = InferQueryRow<ReturnType<typeof makeReport>> // { _id: string, total: number }
```

## Contract

Export one type from the package root. Constrain the entire argument to the structural query surface, requiring async iteration and a zero-argument `toArray()` returning a promised array. Extract the iterator element distributively after that constraint. Every member must qualify. A query mixed with a promise produces a diagnostic at the alias. Third-party queries with the same surface qualify. The iterator is authoritative for structural inputs. MongoShape guarantees both consumers agree on its own queries.

Keep the existing definition helpers, method signatures, runtime exports and consumption behavior. No public query classes, brand, manual result parameter or runtime helper. Include this helper in later shape-changing stage tests alongside independent type assertions.

## Implementation issues

- [01 · Export InferQueryRow for finds and pipelines](issues/01-export-query-row.md)
