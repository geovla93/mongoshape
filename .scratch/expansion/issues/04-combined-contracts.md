# Verify group and array behavior across the five extensions

Status: claimed
Type: task
Blocked by: array-filters/02, group-accumulators/02, unwind/02, compound-group-keys/02, array-updates/02

[Specification](../spec.md) · [Delivery map](../map.md)

Review [filters](../../array-filters/issues/02-element-conditions.md), [accumulators](../../group-accumulators/issues/02-average.md), [unwind](../../unwind/issues/02-preserve-parents.md), [named keys](../../compound-group-keys/issues/02-use-key-components.md) and [updates](../../array-updates/issues/02-add-to-set.md) together before starting the two P3 stages.

## Acceptance

- [x] On one mapped tags definition, compare absent, null, empty, nullable-element and repeated-element fixtures across filters and both unwind modes. Show that nullable elements do not authorize a nullable update target. Repeat on a required array after both append operations.
- [x] On the same group, combine named key components, extrema, averages, sum and count. Project a component, filter by an alias and regroup. Verify exact results, wrong kinds, conditional alternatives and the existing scalar and null key examples.
- [x] Pass a saved element condition through a guarded nested array update. Neither the element predicate nor a sibling `$or` supplies the required parent condition. Inspect what the driver receives and the records that remain unchanged.
- [x] Resolve mismatches in the shared implementation and tests. Record integrated compiler, editor, installed-consumer and replica-set results.

## Answer

Reviewed the five extensions together and added a cross-feature replica-set case for mapped array filters, default and preserving unwind, required-array `$push`/`$addToSet`, nullable-container rejection, named keys with `$min`, `$max`, `$avg`, `$sum` and `$count`, then projection, alias filtering and regrouping. The driver-boundary check uses a saved embedded-document element condition on application path `shipping.addresses`, mapped to `shipping_address.address_list` with child `postalCode` mapped to `postal_code`. The element condition and a sibling `$or` cannot guard the optional `shipping` parent, while a direct `$hasValue` condition in `$and` maps to the expected stored path and reaches the driver. No shared implementation mismatch surfaced.

Added an independently written `InferQueryRow` expectation for the combined accumulator row and the projected/regrouped row. Existing extension cases continue to cover malformed/wrong kinds, conditional type alternatives, and scalar and null keys. README now documents both ordinary and preserving unwind usage, including optional output shape, null elements, and duplicate occurrences. Checks after both append operations filter and unwind the required array while comparing occurrence counts without assuming `$addToSet` ordering.

Verification on 2026-12-28 with Node 26.15.1, pnpm 12.10.1, TypeScript 5.9.3, MongoDB driver 8.0.0 and the isolated MongoDB 8.0 replica set:

- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false check` — passed lint, formatting, package types and consumer types in NodeNext and bundler modes.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false build` — passed.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false test` — passed 219 tests across 2 files. This includes installed-package and editor checks plus replica-set behavior.

## Comments

- 2026-12-28: Claimed on `expansion/combined`, based on `integration/expansion` at `e83f18c`.
- 2026-12-28: Resolved after the integrated compiler, installed editor and consumer checks, build and complete replica-set suite passed. No source implementation change was needed.
- 2026-12-28: Added an embedded `$elemMatch` with distinct application and stored path names, checked the required array after both append operators, and reran the full suite: 219 tests passed across 2 files.

- 2026-12-28: Claimed on `expansion/combined`, based on `integration/expansion` at `e83f18c`.
