# Replace a top-level array with its elements

Status: open
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Add the default typed stage to [aggregation](../../../src/collection/aggregate.ts). Retain source-branch independence and expose only legal next operations.

## Acceptance

- [ ] The five paid fixtures produce four rows by default. Group for null once, sale twice and vip once. Exclude an open control. Compare native results and preserve array versus iterator row equality.
- [ ] Unwind `addresses` stored as `address_list`. Assert `$address_list` then `address_list.postal_code`. Repeat after copying to `destinations`, using `destinations.postal_code`. Only the unwound branch offers child paths and drops array operators for that field.
- [ ] Reject unsupported operands, an already unwound scalar and a missing alternative before I/O. Preserve correlated alternatives when choosing between two valid arrays. Test missing input, malformed scalar storage and a malformed returned postal code whose error path no longer has the old array index.
- [ ] Verify sessions, early close, repeated consumption, original array shape and sibling branches.

## Comments
