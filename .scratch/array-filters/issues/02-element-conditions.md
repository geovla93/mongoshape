# Require one address to satisfy every condition

Status: claimed
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Match an exact length and all requested values](01-length-and-membership.md).

Add element-local completion, recursive exact checking and stored path mapping. Reuse the [field resolver](../../../src/collection/field-path.ts) in the element’s own scope.

## Acceptance

- [ ] Give A addresses GR/11527 and US/10558, B GR/10558 and US/10001, C no addresses. A and B have both requested tags. Only B qualifies and retains both addresses. Compare with an independent stored filter on `address_list` using `postal_code`.
- [ ] Check nullable equality, multiple legal comparisons, an outer `$or`, a copied array alias and an alternative missing the array. Reject an empty condition, an unknown sibling beside a valid key, stored-only names, unsupported operators, scalar arrays and invalid saved alternatives. Verify application and stored error paths.
- [ ] Use disposable copies for guarded update and delete. Confirm only B changes and the element predicate cannot replace a required parent guard. Verify parity on reads, counts, distinct and pipeline match.

## Comments
