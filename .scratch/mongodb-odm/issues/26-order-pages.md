# 26: Sort and page projected orders

**What to build:** Show a predictable page of customer IDs ordered by the amount and then by the order ID, even when neither sort field appears in the returned rows.

**Blocked by:** 25 (Select customer and address fields)

**Status:** ready-for-agent

- [ ] Both `find` and `findOne` sort by one or more declared scalar paths in caller order. Check descending amount and ascending ID on tied amounts. Inspect mapped sort keys, including a nested path, and verify that no tie-breaker is added implicitly.
- [ ] Only `find` accepts a nonnegative integer skip and positive integer limit. Verify the page after skipping, the empty page beyond the last match and the first sorted `findOne` result. Sorting remains optional.
- [ ] Assert the projection’s exact result type with and without sorting. Sort fields outside the projection remain inaccessible on the result. A saved query preserves the supplied sort even if its source object changes.
- [ ] Diagnose invalid directions, unknown or non-scalar keys, empty sorts, invalid page sizes and unsupported options. Exercise invalid runtime options before any driver operation. Check synchronous `find` errors and rejected `findOne` promises.
