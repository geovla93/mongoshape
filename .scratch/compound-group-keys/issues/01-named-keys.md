# Group by one or more named scalar values

Status: open
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Extend the existing scalar and null [key resolution](../../../src/collection/aggregate.ts#L545-L614) to emit an embedded key with literal child names.

## Acceptance

- [ ] Check the two-component example and a one-component required postal path. For c1 paid 65 and 45, c1 open 10 and c2 paid 65, expect totals 110, 10 and 65 with counts 2, 1 and 1. Compare sorted native results, the mapped input key, exact rows and empty input.
- [ ] Test ObjectId, Date and literal components, repeated names at different levels, conditional key shapes and missing alternatives. Confirm the two existing postal rejections still fail for the right reason. Replace obsolete error wording describing scalar-only support.
- [ ] Reject empty, reserved, computed, widened, malformed and inaccessible components before I/O. Verify safe own `__proto__` handling, order, symbols, getters and mutation after capture. Preserve scalar, nullable scalar and literal-null grouping.

## Comments
