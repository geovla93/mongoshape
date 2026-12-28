# Check reusable inserts, updates and deletes

Status: open
Type: task
Blocked by:

[Specification](../spec.md) · [Delivery map](../map.md)

Make the same reusable argument checks effective across all six write methods. Start from the [collection signatures](../../../src/collection/collection.ts) and [parent guards](../../../src/collection/update-guards.ts).

## Acceptance

- [ ] Compare an insert input with a full read. A defaulted field can be omitted on insert. Check both single and ordered batch calls, including a bad saved array element or hidden extra key late in the batch. Verify no partial submission on validation failure and ordered driver ObjectIds on success.
- [ ] Check insert completions, legal update operators, guarded dotted paths, and filter suggestions on both delete methods. Cover required, optional and nullable fields, `$set`, `$unset` and `$inc`. Reject root ID changes, unknown paths, incompatible scalar kinds and conflicting paths.
- [ ] Reuse a returned filter in updates and deletes. Exercise omitted versus explicitly undefined values, null, false, zero and empty strings on corresponding fields. Reject empty single-write filters and an unconditioned alternative at runtime. Preserve intentional empty multi-write filters, acknowledgements and unrelated stored data.
- [ ] Compare stored paths and counts with the native driver. Prove no insert defaults on updates, unchanged session ownership and preserved partial driver errors. Correct any mismatch across sibling methods.

## Comments
