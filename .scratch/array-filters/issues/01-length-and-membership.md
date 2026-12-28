# Match an exact length and all requested values

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Extend [filter types and mapping](../../../src/collection/filter.ts) and current-row match checking. Use `tags` mapped to `labels` with nullable literal choices `sale` and `vip` in an optional nullable array.

## Acceptance

- [x] Test omitted, null, [], [null], ["sale"], ["vip","sale"], ["sale","sale"] and a malformed scalar "sale". Zero matches only []. Both requested tags with size two select only the two different values. One requested tag never matches the scalar, including on update and delete. Verify the mapped array guard and conjunction.
- [x] Reject empty, sparse, null-bearing, wrong-choice and extra-key lists. Check a mutable saved BSON value is captured. Reject negative, fractional, nonfinite and over-limit sizes. Verify both size endpoints on supported servers using small fixtures. Never allocate a maximum-size array.
- [x] Check literal diagnostics and dynamic rejection, logical alternatives, projection aliases and the full set of filter-taking methods. Preserve existing `$contains: null`, presence checks, filter reuse and exact returned rows.

## Answer

Implemented `$size` and `$all` with exact validation, mapped-array guards and conjunctive lowering. Focused installed lookup coverage and editor/compiler probes passed (Node 26.15.1, TypeScript 5.9.3). Small-fixture server checks passed on 8.0.0, 8.0.40, 8.3.18 and 9.0.9, including both size endpoints, `$all` with `$size`, malformed scalar storage and writes. Full integrated tests and release matrix remain scheduled after issue 02 and review.

## Comments
