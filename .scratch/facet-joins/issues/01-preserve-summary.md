# Enrich the leaderboard without multiplying revenue

Status: open
Type: task
Blocked by: typed-lookup/02, typed-facet/02, unwind/02

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [joins on reshaped rows](../../typed-lookup/issues/02-reshaped-joins.md), [standalone facets](../../typed-facet/issues/02-facet-reports.md) and [preserving unwind](../../unwind/issues/02-preserve-parents.md).

Enable lookup and unwind on the facet builder together with their integrated safeguards. Reuse normal stage validation and the parent binding.

## Acceptance

- [ ] Verify all three cases in the specification against a native pipeline. Inspect the aggregate command for one prefix and one session. Lookup and unwind occur only in the detail branch. Check the restricted leader limit and empty input.
- [ ] Assert exact independent array types, including `matches` as a full array, a required customer or an optional customer as appropriate. Verify mapped IDs, child paths, final validation errors, separate completions and result inference through `InferQueryRow`.
- [ ] Preserve callback identity checks, independent siblings and the allowlist. Reject nested facets, execution and foreign keys outside the binding after either new method. Update the original branch restriction tests to identify the two newly permitted stages. Publish the example in the package documentation with the duplicate-count warning.

## Comments
