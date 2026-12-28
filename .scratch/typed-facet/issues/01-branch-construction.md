# Separate stage construction from query consumption

Status: open
Type: task
Blocked by: expansion/04

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [expansion/04 · Verify group and array behavior across the five extensions](../../expansion/issues/04-combined-contracts.md).

Separate [stage construction and execution](../../../src/collection/aggregate.ts#L484-L501) internally. Preserve the current public chain while supporting a builder with no terminal methods.

## Acceptance

- [ ] Re-run the existing paid totals, ranked and qualifying branches. Preserve captured snapshots, six independent cursors for six consumptions, session identity, validation and close behavior. Keep the existing public executable query signatures compatible.
- [ ] Give each internal branch a distinct origin and an initially empty stage list. Test that valid stage chains use current fields, preserve alternatives and leave the parent and siblings untouched. Verify construction performs zero driver I/O.
- [ ] Test stage restrictions after multiple chained calls. A parent query, identity branch, promise or another callback’s structurally identical result cannot be accepted as a completed branch. Confirm the runtime identity check independently of static typing. Keep internal builders private.

## Comments
