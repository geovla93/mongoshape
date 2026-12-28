# Export InferQueryRow for finds and pipelines

Status: open
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Add the root type export in [index.ts](../../../src/index.ts#L19-L22) and public consumer examples. Keep the existing independent [summary assertions](../../../test/consumer/arguments.ts#L121-L149).

## Acceptance

- [ ] A full paid find keeps both status literals. Test ID exclusion, amount exclusion, selected nested postal code under an optional nullable parent, and a runtime choice of two projections. Discarded fields fail and alternatives require narrowing.
- [ ] Check the report factory, original and renamed branches, regrouping with a literal null key, nullable copied address and a choice of number or Decimal128 sum. A union of two queries yields both row types. Check row, nested leaf and accumulator for accidental `any`.
- [ ] Reject definitions, arrays, promises from findOne or toArray, either consumer alone and a mixed query/promise union at type use. Accept a structural equivalent. Compare with independent expected types, iterator variables and `Awaited<ReturnType<typeof query.toArray>>[number]`.
- [ ] Verify the type import in both installed consumer modes. No driver interaction is needed to infer a type. Document both examples and the structural boundary.

## Comments
