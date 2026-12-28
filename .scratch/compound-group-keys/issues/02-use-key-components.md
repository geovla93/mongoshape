# Project, filter, sort and regroup by key components

Status: open
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Group by one or more named scalar values](01-named-keys.md).

Carry the embedded group key through all remaining stages. Keep [projection rules](../../../src/collection/projection.ts) consistent with existing ID inclusion and exclusion.

## Acceptance

- [ ] The projected paid branch returns c1/110 and c2/65 with exactly those fields. Regroup by `"$_id.state"` for paid 175 and open 10. A whole-key alias supports paths under its new name.
- [ ] Check completions for the child names, correct literal filtering and preservation of branch alternatives. Reject `_id.customer_id`, old source fields, invalid states, whole-document sorting and missing component names.
- [ ] Insert a malformed order missing its required customer via the driver. Inspect the native key. A retained missing component fails at its nested result path. Dropping the key allows valid totals. Verify branch reuse, session, both consumers and the independent source query.

## Comments
