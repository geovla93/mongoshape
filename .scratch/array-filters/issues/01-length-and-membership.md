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

Implemented `$size` and `$all` with exact input validation, mapped-array guards and conjunctive lowering. The acceptance checks cover size boundaries, malformed scalar storage, update and delete guards, editor diagnostics, dynamic rejection, logical alternatives, projections and filter-taking methods. `pnpm 12.10.1 check`, `pnpm build` and `pnpm test` passed, with 208 tests passing. The full release matrix passed 36/36 rows, including installed consumer and runtime checks across Node 22.24.0, 24.24.0 and 26.15.1; TypeScript 5.9.2, 5.9.3, 6.0.3, 7.0.2 and 7.1.2; drivers 7.6.0, 7.10.1 and 8.0.0; servers 8.0.0, 8.0.40, 8.3.18 and 9.0.9; and NodeNext and bundler modes. See the [verified release results](../release-results.json). The tested local tarball matched the ledger SHA-256. No remaining limitations were recorded.

## Comments

Final integrated verification is recorded in the release ledger linked above. The full run used the corrected test cursor at commit `25d207f`.
