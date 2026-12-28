# Keep parents with missing, null or empty arrays

Status: open
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Replace a top-level array with its elements](01-unwind-elements.md).

Add the preservation option with exact literal and dynamic-boolean inference. Document how callers can keep a parent with zero matches.

## Acceptance

- [ ] Compare all five fixtures with the native command. Expect seven preserved rows and distinguish absent keys from explicit null. No input still gives no rows. A required empty array can leave the key absent.
- [ ] Test independent container and element nullability, optional arrays, mapped embedded fields, literal false, true and a returned boolean. Check later match, projection and grouping use the resulting field shape.
- [ ] Reject invalid options, accessors and hidden extra keys. Mutating a saved option after construction cannot change the command or validation. Verify empty array preservation using a stand-in for an empty join without depending on lookup.

## Comments
