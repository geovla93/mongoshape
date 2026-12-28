# Verify group and array behavior across the five extensions

Status: open
Type: task
Blocked by: array-filters/02, group-accumulators/02, unwind/02, compound-group-keys/02, array-updates/02

[Specification](../spec.md) · [Delivery map](../map.md)

Review [filters](../../array-filters/issues/02-element-conditions.md), [accumulators](../../group-accumulators/issues/02-average.md), [unwind](../../unwind/issues/02-preserve-parents.md), [named keys](../../compound-group-keys/issues/02-use-key-components.md) and [updates](../../array-updates/issues/02-add-to-set.md) together before starting the two P3 stages.

## Acceptance

- [ ] On one mapped tags definition, compare absent, null, empty, nullable-element and repeated-element fixtures across filters and both unwind modes. Show that nullable elements do not authorize a nullable update target. Repeat on a required array after both append operations.
- [ ] On the same group, combine named key components, extrema, averages, sum and count. Project a component, filter by an alias and regroup. Verify exact results, wrong kinds, conditional alternatives and the existing scalar and null key examples.
- [ ] Pass a saved element condition through a guarded nested array update. Neither the element predicate nor a sibling `$or` supplies the required parent condition. Inspect what the driver receives and the records that remain unchanged.
- [ ] Resolve mismatches in the shared implementation and tests. Record integrated compiler, editor, installed-consumer and replica-set results.

## Comments
