# How should field name mapping work across operations?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 08
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which names do callers use in field paths and see in operation results and validation errors? Where does MongoShape translate between application and stored names?

Use an order whose application fields `id`, `customerId` and `shipping.postalCode` are stored as `_id`, `customer_id` and `shipping_address.postal_code`. Trace a filter, a projection excluding the ID, a partial update and a validation failure on a nested field. What happens when a caller supplies a stored path or mixes both names? What names may be used if a key contains a path separator?

Follow the paid-order pipeline through grouping by customer. Where does the source field mapping stop applying? How are the group's `_id` and computed aliases distinguished from the order's root ID? Show the same lookup through `db.shopOrders` and directly through `nativeDb.collection("orders")` as described in [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md).

Trace the projection copies from [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md). When `shipping` becomes `destination`, how is a later reference to `destination.postalCode` translated? What happens when a projection copies the group key to `customerId`, reusing the name of a discarded order field?

## Depends on

- [How should developers declare a collection?](08-collection-definition.md)

## Answer

Resolve each typed field path by its **application names** in the current document. Translate each segment once when building the driver operation. On the way back, read the corresponding stored keys and return application names. Apply the same rule to embedded documents and documents inside arrays. Field paths still stop at arrays.

### Names in a collection definition

Each application name and each stored name is one segment. Reject an empty name, a dot, a leading `$` or a null character in either name. Check visible mistakes in TypeScript and reject invalid definitions at construction. A dot in a path always separates fields. Use the driver directly for a literal key containing a dot.

With the orders in [How should developers declare a collection?](08-collection-definition.md), callers use `id`, `customerId` and `shipping.postalCode`. Reject `_id`, `customer_id`, `shipping_address.postal_code` and mixed paths such as `shipping.postal_code`. Reject a filter containing both `customerId` and `customer_id` even if their values agree. Check visible mistakes in TypeScript and all inputs before calling the driver.

An application name can match a **different** sibling's stored name. Consider a separate definition with these two fields.

```ts
const customerFields = {
  customerId: string("customer_id"),
  customer_id: string("legacy_id")
}
```

Here both application keys are valid. The filter `{ customerId: "c1", customer_id: "old1" }` maps to `{ customer_id: "c1", legacy_id: "old1" }`. A read reverses that mapping. A filter on `customer_id` always targets `legacy_id`. Each set of sibling names must be unique within itself. The root field stored as `_id` retains its ID behavior regardless of its application name.

### The same lookup through both handles

Use the original orders definition. The typed call illustrates the mapping. [How should a typed query or write read at the call site?](11-query-api.md) will settle its syntax.

```ts
const rows = await db.shopOrders.find(
  { customerId: "c1" },
  { projection: { id: 0, customerId: 1, "shipping.postalCode": 1 } }
).toArray()
// Array<{ customerId: string, shipping?: { postalCode: string } }>

const rawRows = await nativeDb.collection("orders").find(
  { customer_id: "c1" },
  { projection: { _id: 0, customer_id: 1, "shipping_address.postal_code": 1 } }
).toArray()
```

For an order with an address, the typed row is `{ customerId: "c1", shipping: { postalCode: "10558" } }`. The direct driver row is `{ customer_id: "c1", shipping_address: { postal_code: "10558" } }`. Direct calls use the driver's types and skip MongoShape validation. A null address leaves the parent absent in this nested inclusion. Omitting the ID exclusion would also return `id` through MongoShape and `_id` through the driver.

Use the same translation for read, update and delete filters, sorting, projections and `distinct`. For example, `distinct` on `shipping.postalCode` targets `shipping_address.postal_code` and returns `string[]`. A read looks up only the expected stored keys. If an order has both `customer_id` and an extra `customerId`, use `customer_id` and omit the extra key. If only the extra key exists, a read requiring the customer ID fails.

### Writes and validation

Use application names for insert inputs, defaults and complete values supplied to updates. Map their fields recursively. Setting the whole `shipping` value to `{ postalCode: "10558" }` writes `shipping_address: { postal_code: "10558" }`.

To change just `shipping.postalCode`, filter by `id` and explicitly require a present, non-null `shipping` outside any OR. The driver receives the mapped parent name in both the condition and the change.

```ts
await nativeDb.collection("orders").updateOne(
  { _id: orderId, shipping_address: { $ne: null } },
  { $set: { "shipping_address.postal_code": "10558" } }
)
```

Keep the error details from [When should the library validate data?](07-runtime-validation.md). Lead with the application path and include the corresponding stored path when different. Preserve array indices in both paths and report the row index when applicable. Omit raw values.

| Failure | Phase | Application path | Stored path | Reason |
| --- | --- | --- | --- | --- |
| Set a numeric postal code | Input, before the write | `shipping.postalCode` | `shipping_address.postal_code` | Expected string, received number |
| Read a selected numeric postal code | Result | `shipping.postalCode` | `shipping_address.postal_code` | Expected string, received number |
| Use `shipping.postal_code` in a filter | Input, before the read | `shipping.postal_code` as supplied | Omitted | Unknown path |

Use the same path rules for default failures. Propagate driver errors unchanged.

### Names after each pipeline stage

Start with the collection's mapping. Match, sort, skip and limit preserve it. A projection keeps the mappings of selected fields. Each new top-level alias uses its literal name in MongoDB. A group discards the incoming mapping and creates a new `_id` and any accumulator aliases.

For [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md), the following stages show what reaches MongoDB.

```ts
[
  { $match: { status: "paid" } },
  { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
  { $match: { total: { $gte: 100 } } },
  { $project: { _id: 0, customerId: "$_id", total: 1 } },
  { $sort: { customerId: 1 } }
]
```

After grouping, only `{ _id: string, total: number }` remains. The group key holds the customer ID. References to `id`, `customerId`, `status` and `amount` fail here. The projection creates a fresh `customerId`, so the sort uses the literal `customerId`. The final inferred result is `{ customerId: string, total: number }[]`. The discarded `customer_id` mapping never returns.

In a separate projection, copying `shipping` to `destination` emits `destination: "$shipping_address"`. The copied document keeps its inner mapping. A later `destination.postalCode` targets `destination.postal_code`, and a result failure reports those two paths. Copying the leaf directly as `postal` emits `postal: "$shipping_address.postal_code"` and gives `postal?: string`. Preserve the existing rules for absent and null values, prior selections and whole arrays.

Check aliases against the **surviving output fields**, including the ID retained by default. Reject a collision in either application or MongoDB names in TypeScript when visible and at runtime before execution. Keeping `customerId` and copying `amount` as `customer_id` would produce two values for the same MongoDB key. Dropping the original field permits that alias. A new alias `id` after dropping the order ID is an ordinary field. The alias `_id` remains reserved. Resolve all source references against the incoming row.

## Comments

**First round** — The developer confirmed application names throughout typed operations, a single segment per field name and both paths on validation errors when they differ. Reject undeclared spellings on input. Read only the declared stored key. A new output alias uses its literal name and a copied document keeps its inner mappings.

**Resolved** — The developer allowed an application name to match another sibling's stored name. Always resolve the application name. Check alias collisions against surviving fields in both sets of names and allow reuse after a field is dropped.
