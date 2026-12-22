# How should a pipeline expose fields after each stage?

Status: resolved
Type: prototype
Label: wayfinder:prototype
Blocked by: 08, 10, 12, 17
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which TypeScript interface lets a developer discover each stage's available fields and infer the final result without annotations?

Compare a staged builder with an alternative using the same paid-order pipeline. After grouping, show completion for the total, rejection of the old status field, and the final inferred result. Try extracting part of the pipeline and check where an error appears.

Start both examples from `db.shopOrders`. Where does the caller supply a session? Show that `toArray()` and `for await` expose the same inferred group fields.

Extend the example to rank customers by total, then project the group key as `customerId` and omit `_id`. How does each interface show that `customerId` is available again and `_id` is gone?

Try the copies in [How should field name mapping work across operations?](17-field-name-mapping.md). Show completion for `destination.postalCode` after copying `shipping`. Where does the editor flag the alias `customer_id` when the projection keeps `customerId`?

## Depends on

- [How should developers declare a collection?](08-collection-definition.md)
- [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md)
- [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md)
- [How should field name mapping work across operations?](17-field-name-mapping.md)

## Answer

Use a **method chain** for typed aggregation. Start with `db.shopOrders.aggregate()` or `db.shopOrders.aggregate({ session })`. Each call to `match`, `group`, `sort`, `skip`, `limit` or `project` returns a lazy query whose next stage sees the current row. A saved chain retains that row type. Both prototypes inferred the same inline results, but saving a plain stage array lost the order and widened the field references.

Use application field paths as keys in filters, sorts and selections. Prefix a path with `$` when reading its value in a group or a projection copy. Keep the MongoDB operators inside the stage arguments. The stage methods follow [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md).

### Paid orders by customer

```ts
const totals = db.shopOrders.aggregate({ session })
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })

const qualifying = totals.match({ total: { $gte: 100 } })
const rows = await qualifying.toArray() // { _id: string, total: number }[]

for await (const row of qualifying) {
  console.log(row._id, row.total) // string, number
}
```

In `totals.match({ … })`, offer only `_id` and `total` as field names. The group key holds the customer ID. Reject `totals.match({ status: "paid" })` at `status`. The original `id`, `customerId` and `amount` are unavailable too.

Pass the application's session once, at the start. Building the chain checks and captures inputs. Each consumption opens a fresh cursor with that session and validates the final rows, as in [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md).

### Ranking and renaming

```ts
const ranked = qualifying
  .sort({ total: -1, _id: 1 })
  .limit(10)
  .project({ _id: 0, customerId: "$_id", total: 1 })

const leaders = await ranked.toArray() // { customerId: string, total: number }[]
```

The sort breaks ties by customer key. After projection, suggest `customerId` and `total`. A further `ranked.sort({ customerId: 1 })` reorders the selected customers by the literal alias `customerId`. Reject `ranked.sort({ _id: 1 })` at `_id`.

To skip the first customer, put `.skip(1)` between the sort and limit. To summarize all qualifying customers instead, use a second group.

```ts
const summary = qualifying.group({
  _id: null, sum: { $sum: "$total" }, customers: { $count: {} }
})
// Inferred row: { _id: null, sum: number, customers: number }
```

### Copying fields

Use the required, nullable address from [How should developers declare a collection?](08-collection-definition.md).

```ts
const destinations = db.shopOrders.aggregate()
  .project({ id: 0, destination: "$shipping" })
  .match({ "destination.postalCode": "10558" })
// Inferred row: { destination: { postalCode: string } | null }

const codes = db.shopOrders.aggregate()
  .project({ id: 0, postal: "$shipping.postalCode" })
// Inferred row: { postal?: string }
```

Offer `destination.postalCode` after the copy. The driver receives `destination.postal_code`. Copying the whole address preserves a null value. Copying its leaf omits `postal` when the address is null.

In `.project({ id: 0, customerId: 1, customer_id: "$amount" })`, flag the alias `customer_id`. The selected `customerId` already uses that stored name. Omitting `customerId: 1` frees the alias. See [How should field name mapping work across operations?](17-field-name-mapping.md).

## Comments

**Initial comparison** — [Compare a method chain with an array of stages](file:///private/tmp/mongoshape-pipeline.n1yo1n6c/.scratch/mongodb-odm/prototypes/pipeline-api.prototype.html). The offline page offers both TypeScript sketches for each example. To recover it from the local prototype branch, open the file produced by this command.

```sh
git show prototype/pipeline-api:.scratch/mongodb-odm/prototypes/pipeline-api.prototype.html > /tmp/pipeline-api.prototype.html
```

TypeScript 5.9.3 checked both sketches with the settings from [Which environments must the npm package support?](05-compatibility.md), MongoDB 8.0.0 driver types and limited MongoShape declarations. The language service supplied the suggestions inside the next match. The compiler inferred the array element and the async iteration variable independently.

| Example | Method chain | Stage array |
| --- | --- | --- |
| Match after grouping | Suggests `_id` and `total`, flags `status` | Same |
| Project the key as `customerId` and drop `_id` | Suggests `customerId` and `total`, flags a later sort on `_id` | Same |
| Copy the address or collide with a stored name | Suggests `destination.postalCode`, flags the alias `customer_id` when keeping `customerId` | Same |
| Save the minimum total in `atLeast` | Works after grouping. Before grouping, TS2345 at `atLeast`. | Works after grouping. Before grouping, TS2322 at `$match`. |
| Save the first two stages and continue | The saved query keeps both group fields. | A plain array loses stage order and widens the references. TS2345 at the array passed to `aggregate`. An application helper that preserves the tuple works with the saved condition. |

Saving just the mutable group object widens its references to `string`. The two sketches flag `byCustomer` at the method call and `$group` in the array respectively. These locations describe the prototype declarations. All 24 examples were exercised in a browser with simulated data. No MongoDB server or package implementation was involved.

**Resolved** — The developer chose the method chain for the first release. [Which forms of query reuse must preserve inference?](15-query-reuse.md) covers the remaining questions about sharing conditions and pipeline fragments.
