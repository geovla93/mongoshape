# Enrich the leaderboard without multiplying revenue

Status: resolved
Type: task
Blocked by: typed-lookup/02, typed-facet/02, unwind/02

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [joins on reshaped rows](../../typed-lookup/issues/02-reshaped-joins.md), [standalone facets](../../typed-facet/issues/02-facet-reports.md) and [preserving unwind](../../unwind/issues/02-preserve-parents.md).

Enable lookup and unwind on the facet builder together with their integrated safeguards. Reuse normal stage validation and the parent binding.

## Acceptance

- [x] Verify all three cases in the specification against a native pipeline. Inspect the aggregate command for one prefix and one session. Lookup and unwind occur only in the detail branch. Check the restricted leader limit and empty input.
- [x] Assert exact independent array types, including `matches` as a full array, a required customer or an optional customer as appropriate. Verify mapped IDs, child paths, final validation errors, separate completions and result inference through `InferQueryRow`.
- [x] Preserve callback identity checks, independent siblings and the allowlist. Reject nested facets, execution and foreign keys outside the binding after either new method. Update the original branch restriction tests to identify the two newly permitted stages. Publish the example in the package documentation with the duplicate-count warning.

## Answer

Enabled `lookup` and `unwind` in facet branch callbacks. The branch builder carries the originating schema registry through every stage, so existing lookup mapping, current-row field inference, unwind output inference, callback identity checks, and runtime validation continue to apply. Nested facets and execution remain unavailable. Added exact `InferQueryRow` assertions for the lookup array, default unwind customer, and preserving unwind optional customer.

Added the three specified report cases and compared each with an independently authored native facet. The tests inspect one parent aggregate with the prefix once, session forwarding, branch-local lookup/unwind, the leader limit, empty input, mapped customer IDs and child fields, and a final nested validation error at `leaders.2.matches.profile.label` (stored path `leaders.2.matches.profile_doc.full_label`). Added installed editor completion probes for both new stages before and after chaining, including joined child paths such as `matches.profile.label`; execution and nested facets remain hidden. README now includes the composed report and explains that expanded detail rows duplicate totals while the summary counts customers once.

- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false check` — passed lint, format, package typecheck, and consumer typechecks in NodeNext and bundler modes.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false build` — passed; TypeScript 5.9.3 declarations built.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false test` — passed 225 tests across 2 files on the isolated replica set (pnpm 12.10.1, Vitest 5.1.2).
- Focused composition and installed editor checks passed, including join-only, default unwind, preserving unwind, limit-one, empty input, foreign-key scope checks and child path completions.

## Comments

- 2026-12-28: Claimed on `expansion/composition`, based on `integration/expansion` at `ba7662e`. TDD seams: the public `aggregate().facet(...)` construction boundary for TypeScript/runtime callback and stage acceptance; the public `toArray()` result boundary for native aggregate parity, session/command capture and nested validation; installed TypeScript language-service completion at the branch method call sites. These cover type legality, execution and editor help.
- 2026-12-28: Resolved on `expansion/composition` after the integrated checks and replica set suite passed.
