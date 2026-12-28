# Match an exact length and all requested values

Status: claimed
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Extend [filter types and mapping](../../../src/collection/filter.ts) and current-row match checking. Use `tags` mapped to `labels` with nullable literal choices `sale` and `vip` in an optional nullable array.

## Acceptance

- [ ] Test omitted, null, [], [null], ["sale"], ["vip","sale"], ["sale","sale"] and a malformed scalar "sale". Zero matches only []. Both requested tags with size two select only the two different values. One requested tag never matches the scalar, including on update and delete. Verify the mapped array guard and conjunction.
- [ ] Reject empty, sparse, null-bearing, wrong-choice and extra-key lists. Check a mutable saved BSON value is captured. Reject negative, fractional, nonfinite and over-limit sizes. Verify both size endpoints on supported servers using small fixtures. Never allocate a maximum-size array.
- [ ] Check literal diagnostics and dynamic rejection, logical alternatives, projection aliases and the full set of filter-taking methods. Preserve existing `$contains: null`, presence checks, filter reuse and exact returned rows.

## Comments
