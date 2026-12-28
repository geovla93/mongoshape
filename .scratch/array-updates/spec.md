# Append scalar elements with guarded updates

[Plan 016](../../plans/016-array-updates.md) · P2 · [Shared requirements](../expansion/spec.md) · [Delivery map](../expansion/map.md)

## User outcome

Append a scalar or add it only if absent in a single database update. A customer support tool can retain existing tags without fetching and replacing the array.

```ts
await db.shopOrders.updateOne({ id }, { $push: { tags: "expedite" } })
await db.shopOrders.updateMany({ status: "paid" }, { $addToSet: { tags: "paid" } })
```

## Partial update contract

- Allow both operators on updateOne and updateMany. A nonempty operator object supplies one value per target. Each target must be a required, non-nullable array of scalars. Derive values from the element, preserving literal choices and native BSON. Permit null only for a nullable element. Reject optional or nullable containers, documents, nested arrays, indexing, modifiers such as `$each`, upserts and removals.
- [`$push`](https://www.mongodb.com/docs/manual/reference/operator/update/push/) appends even a repeat. [`$addToSet`](https://www.mongodb.com/docs/manual/reference/operator/update/addtoset/) leaves existing duplicates in place and adds a missing value once. Give no set ordering guarantee.
- For dotted targets, require each optional or nullable embedded parent to have an unconditional `$hasValue: true`, or `$ne: null` for a nullable parent. Accept direct or `$and` conditions. Presence alone, `$or` and element conditions do not establish that guard.
- Check every operator pair for identical and ancestor/descendant conflicts within each possible update. Preserve disjoint changes and mutually exclusive valid alternatives. Apply existing root ID, empty-filter, session and acknowledgement rules.
- No pre-read, insert default, MongoShape retry or automatic rollback. The caller’s driver settings remain in force. A missing required array in malformed storage may be created by the server. Null and scalar targets fail at the server. A multi-update error can follow partial changes. Preserve that error and any partial result.

## Implementation issues

- [01 · Append one scalar with $push](issues/01-push.md)
- [02 · Add a value once with $addToSet](issues/02-add-to-set.md)
