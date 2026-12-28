# Append one scalar with $push

Status: open
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Extend [update operands and mapping](../../../src/collection/update.ts) and both the path-conflict and parent-guard type checks in [update guards](../../../src/collection/update-guards.ts). Use the same runtime resolver as existing operators.

## Acceptance

- [ ] Push "paid" into ["paid"]. Expect two occurrences, matched 1 and modified 1. Repeat on two paid orders with updateMany, leaving an open control untouched. Verify an unmatched filter, unrelated stored fields and zero default invocations.
- [ ] Push to `shipping.labels` with an unconditional guard. Capture `shipping_address.label_list`. Reject absent guards, `$exists` alone, guards solely inside `$or`, replacing the parent and changing the same path via `$set`. Check disjoint and conditional updates.
- [ ] Check choices, nullable elements, wrong BSON, invalid targets, empty or modified operands and hidden keys. Reject invalid calls before I/O. Inspect one native update and no pre-read on success.
- [ ] Test missing, null and scalar legacy data in isolated cases. Preserve unacknowledged-write protection, original driver errors and counts for both methods.

## Comments
