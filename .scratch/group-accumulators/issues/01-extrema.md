# Report minimum and maximum values

Status: open
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Extend the [group contract and runtime dispatcher](../../../src/collection/aggregate.ts#L614-L714) with both extrema. Derive the new field from the resolved operand, preserving kind and relevant nullability.

## Acceptance

- [ ] For paid orders 65 and 45 one day apart and a later open control, return low 45, high 65 and the later paid date. Compare independently written native stages on `total_amount` and `placed_at`. Verify date and decimal identity, repeated reads and the unchanged source branch.
- [ ] Test required, optional, nullable and nested operands, no usable values, empty input and alternative references. Preserve the exact alias type when filtering, projecting and regrouping.
- [ ] Reject invalid kinds, invalid arity, stale fields and extra keys before execution. Inject a wrong-kind extremum and unexpected null. Assert the error alias and row index only when retained. Keep the [misspelled accumulator](../../../test/lookup.test.mjs#L6156-L6160) invalid and update the supported-operator message.

## Comments
