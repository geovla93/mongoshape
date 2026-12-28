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

Implemented `$size` and `$all` with exact input validation, mapped-array guards and conjunctive lowering. Acceptance checks cover size boundaries, malformed scalar storage, write guards, editor diagnostics, dynamic rejection, logical alternatives, projections and filter-taking methods. With pnpm 12.10.1, `pnpm check`, `pnpm build` and `pnpm test` passed with 208 tests. `node test/release-matrix.mjs --all` passed all 36 rows on one tarball. The matrix covered Node 22.24.0, 24.24.0 and 26.15.1, TypeScript 5.9.2, 5.9.3, 6.0.3, 7.0.2 and 7.1.2, drivers 7.6.0, 7.10.1 and 8.0.0, servers 8.0.0, 8.0.40, 8.3.18 and 9.0.9, and NodeNext and bundler modes. See the [verified release results](../release-results.json). The local tarball SHA-256 matches the ledger.

## Comments

Final integrated verification is recorded in the release ledger linked above. The full run used the corrected test cursor at commit `25d207f`.
