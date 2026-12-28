# Check reusable definitions, filters and read results

Status: claimed
Type: task
Blocked by:

[Specification](../spec.md) · [Delivery map](../map.md)

Exercise the same mapped order definition from declaration through every existing read. See [field definitions](../../../src/index.ts), [read options](../../../src/collection/read-options.ts) and [filter checking](../../../src/collection/filter.ts). Fix discrepancies in shared checks where a case fails.

## Acceptance

- [ ] Bind the same definitions in two databases. Check schema key completions, duplicate names, an alternate root ID, a distinct application `_id`, literal choices, nullable parents, optional arrays with nullable elements and insert defaults. Verify the declaration snapshot survives later mutation.
- [ ] Use a saved equality filter checked with `satisfies Pick<Order, "status">`, a returned comparison and nested logical alternatives across find, findOne, count and distinct. Reject typos beside valid keys, wrong BSON, invalid choices, undefined field values and extra options. Verify zero driver work on invalid input.
- [ ] Check completions for filter paths, projection, sort and distinct. Omit stored-only names, array traversal and unsupported options. Test inline and returned conditional projections. Confirm selection affects both the returned keys and inferred type.
- [ ] Confirm full and projected rows, a null findOne, zero count and no distinct results. Compare mapped native commands, session, nullable leaf behavior and invalid-result errors. Preserve existing skip and limit behavior and sorted key order.

## Comments
