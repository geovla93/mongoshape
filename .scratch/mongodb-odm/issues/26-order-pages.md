# 26: Sort and page projected orders

**What to build:** Show a predictable page of customer IDs ordered by the amount and then by the order ID, even when neither sort field appears in the returned rows.

**Blocked by:** 25 (Select customer and address fields)

**Status:** resolved

- [x] Both `find` and `findOne` sort by one or more declared scalar paths in caller order. Check descending amount and ascending ID on tied amounts. Inspect mapped sort keys, including a nested path, and verify that no tie-breaker is added implicitly.
- [x] Only `find` accepts a nonnegative integer skip and positive integer limit. Verify the page after skipping, the empty page beyond the last match and the first sorted `findOne` result. Sorting remains optional.
- [x] Assert the projection’s exact result type with and without sorting. Sort fields outside the projection remain inaccessible on the result. A saved query preserves the supplied sort even if its source object changes.
- [x] Diagnose invalid directions, unknown or non-scalar keys, empty sorts, invalid page sizes and unsupported options. Exercise invalid runtime options before any driver operation. Check synchronous `find` errors and rejected `findOne` promises.

## Answer

`find` and `findOne` sort by mapped scalar field paths in caller order without adding a tie-breaker. `find` also supports validated `skip` and `limit` values, including an empty page beyond the results. Sorting does not change the exact projected row type, and saved queries retain a copied sort. Invalid sorts, page sizes and options fail before driver work. `find` reports these errors synchronously while `findOne` rejects. All four acceptance items passed.

Frozen install, `pnpm check`, `pnpm build`, and `CI=true MONGODB_URI=... pnpm test` passed with 83/83 installed-consumer tests. `git diff --check 26319ac..HEAD` passed. A TypeScript 5.9.3 editor probe of public types found the expected diagnostics and inline scalar completions. Verified on Node 24.21.0, pnpm 12.10.1 with a temporary launcher, TypeScript 5.9.3, MongoDB driver 8.0.0, MongoDB Server 8.0.40 replica set, and Vitest 5.1.2 at `5fa6dc4`.
