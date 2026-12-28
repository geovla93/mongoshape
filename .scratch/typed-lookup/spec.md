# Join collections by equality

[Plan 017](../../plans/017-typed-lookup.md) · P3 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

An order report includes all matching customers in one aggregate command. The editor offers the fields of the current row on the left and the selected collection on the right.

```ts
const paid = db.shopOrders.aggregate({ session }).match({ status: "paid" })
const enriched = paid.lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "matches",
})
type Matches = InferQueryRow<typeof enriched>["matches"]
// InferCollectionSelect<typeof customers>[]
```

## Equality join contract

- Accept one exact object with the four required literal properties shown. Resolve `from` by application schema key on the [originating database binding](../../docs/adr/0001-scope-joins-to-the-database-binding.md). Allow a self-join. Reject unknown, inherited and stored-only names, handles from other bindings and raw namespaces.
- Use application field names without `$`. Require a top-level required non-nullable string on each side or an ObjectId on each side. Check declared kinds, excluding `oneOf` and coercion. Resolve the local key after all earlier stages. Resolve the foreign key against its full definition. Check every possible pair, preserving correlation in a union of complete specifications.
- `as` must be a fresh [output alias](../expansion/spec.md#rules-for-every-feature) on every current alternative. Reject retained application and stored-name collisions. The output preserves exactly the current row and adds one required array of full mapped foreign documents, including their declared ObjectIds. Zero matches give an empty array, multiple matches remain separate, and order is unspecified.
- For `shopOrders` stored as `orders` and `shopCustomers` as `customers`, capture `{ $lookup: { from: "customers", localField: "customer_id", foreignField: "customer_code", as: "matches" } }`. Reuse the parent cursor and session. No secondary reads.
- [MongoDB equality lookup](https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/) may match missing keys in malformed data. Keep native equality semantics and final-row validation. Document foreign indexing without creating an index. No foreign pipeline, implicit singleton, relationship declaration, automatic filters or direct traversal through an array.

## Implementation issues

- [01 · Resolve an equality join on the originating binding](issues/01-join-collections.md)
- [02 · Join reshaped rows and validate returned matches](issues/02-reshaped-joins.md)
