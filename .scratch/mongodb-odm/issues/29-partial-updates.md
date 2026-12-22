# 29: Update payments and other selected fields

**What to build:** Mark a confirmed payment as paid without loading or repairing the order. Update selected fields on one or many documents and combine a typed payment update with a direct audit insert in an application-owned transaction.

**Blocked by:** 24 (Search nested fields and arrays)

**Status:** ready-for-agent

- [ ] `updateOne` and `updateMany` require an explicit filter and return exactly `matchedCount` and `modifiedCount` as numbers on acknowledgement. Check one change, an already-paid match with zero modifications and no matches with both counts zero. A single update affects at most one matching document.
- [ ] On separate sets of three open orders, literal and dynamically empty filters each let `updateMany` mark all three paid while preserving IDs. Reject visibly empty single-update filters in TypeScript and either empty value at runtime before any driver call.
- [ ] `$set` takes complete stored values expressed with application names, including embedded documents and whole arrays. Permit null only on nullable fields. `$unset` takes 1 and removes only optional fields, including ones with defaults. Allow `$inc` only on required, non-nullable number or Decimal128 fields with an increment of the same type.
- [ ] Map changed paths once, preserve unrelated stored data and apply no insert defaults. Exercise a nested change under a required non-nullable parent. Reject unsafe changes under optional or nullable parents. Reject empty changes, repeated or overlapping paths, array element writes, root ID changes and explicit undefined at compile time when visible and always before sending.
- [ ] Observe no preliminary fetch. Await the payment update and a direct audit insert sequentially in the same session on a replica set. Verify both persist on commit and neither on abort. The caller controls transaction and session lifetime.
- [ ] Enforce effective write concern, surface unexpected unacknowledged responses without counts and preserve driver errors and partial results. A failed multi-document update can leave some changes applied.
