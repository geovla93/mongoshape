# Resolve an equality join on the originating binding

Status: open
Type: task
Blocked by: expansion/04

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [expansion/04 · Verify group and array behavior across the five extensions](../../expansion/issues/04-combined-contracts.md).

Carry the frozen schema snapshot through [binding](../../../src/index.ts#L228-L254), [collection creation](../../../src/collection/collection.ts) and aggregation. Implement a working equality join with mapped full rows.

## Acceptance

- [ ] Bind the same definitions to two databases. Mutate the caller schema and saved specification after capture. Each query must stay on its original handle and use its captured stored names. Preserve schema-only public keys and existing consumers.
- [ ] Verify string and ObjectId joins, including a self-join of required `managerId` to `id`. Probe schema, local and foreign completions and reject mismatches, bad options, widened aliases and collisions in TS and JS as applicable.
- [ ] Seed zero, one and two matches. Compare by customer ID with a native aggregate, preserving all parents and both BSON IDs. Capture one aggregate per consumption, exact operands and caller session. Preserve the independent unjoined branch.
- [ ] Compare compiler diagnostics for small and wide bindings with unrelated queries included. Record instantiations and check time. Inspect installed declarations for leaked driver methods or recursive collection types.

## Comments
