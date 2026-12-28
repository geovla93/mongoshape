# Require one address to satisfy every condition

Status: resolved
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Match an exact length and all requested values](01-length-and-membership.md).

Add element-local completion, recursive exact checking and stored path mapping. Reuse the [field resolver](../../../src/collection/field-path.ts) in the element’s own scope.

## Acceptance

- [x] Give A addresses GR/11527 and US/10558, B GR/10558 and US/10001, C no addresses. A and B have both requested tags. Only B qualifies and retains both addresses. Compare with an independent stored filter on `address_list` using `postal_code`.
- [x] Check nullable equality, multiple legal comparisons, an outer `$or`, a copied array alias and an alternative missing the array. Reject an empty condition, an unknown sibling beside a valid key, stored-only names, unsupported operators, scalar arrays and invalid saved alternatives. Verify application and stored error paths.
- [x] Use disposable copies for guarded update and delete. Confirm only B changes and the element predicate cannot replace a required parent guard. Verify parity on reads, counts, distinct and pipeline match.

## Answer

Implemented element-local conditions with recursive exact checks and stored path mapping through the field resolver. The acceptance checks verify single-element matching, copied aliases, nullable equality, legal comparisons, logical alternatives, rejection paths, guarded writes and parity across reads, counts, distinct and pipeline matching. `pnpm 12.10.1 check`, `pnpm build` and `pnpm test` passed, with 208 tests passing. The full release matrix passed 36/36 rows across Node 22.24.0, 24.24.0 and 26.15.1; TypeScript 5.9.2, 5.9.3, 6.0.3, 7.0.2 and 7.1.2; drivers 7.6.0, 7.10.1 and 8.0.0; servers 8.0.0, 8.0.40, 8.3.18 and 9.0.9; and NodeNext and bundler modes. See the [verified release results](../release-results.json). The tested local tarball matched the ledger SHA-256. No remaining limitations were recorded.

## Comments

The final full matrix passed after isolated server restarts, using the corrected test cursor at commit `25d207f`. The verified ledger contains only the final successful pass.
