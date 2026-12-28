# Check stage availability and result inference across existing pipelines

Status: open
Type: task
Blocked by:

[Specification](../spec.md) · [Delivery map](../map.md)

Apply the same current-row and method rules to the original six stages before reviewing their interaction with extensions. Reuse [aggregation](../../../src/collection/aggregate.ts) and the [editor runner](../../../test/release-editor.mjs).

## Acceptance

- [ ] Run the paid-order pipeline inline, saved and from a factory. Verify `match`, `sort`, `skip` and `limit` preserve the row. Check `group` and `project` replace or remove fields exactly. Test alternative projections, mapped document copies, ID modes, independent accumulator choices and a wide projection.
- [ ] Offer current paths and legal scalar references only. Verify unavailable source paths after grouping, sibling aliases inside a projection, mixed accumulator objects and invalid numeric stage arguments fail in both TS and JS where observable.
- [ ] Assert identical array and iteration rows. Verify reusable branches, mutation after construction, stored command order and redacted errors with cursor cleanup. A discarded malformed value must not fail the final projection.
- [ ] Extend existing editor probes to cover valid suggestions and unavailable fields at each transition. Keep diagnostics readable on the supplied key. Record baseline compiler diagnostics for later comparison.

## Comments
