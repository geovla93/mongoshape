# Join reshaped rows and validate returned matches

Status: open
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Resolve an equality join on the originating binding](01-join-collections.md).

Use the current field map after every shape change and validate the resulting array through [nested document validation](../../../src/collection/document.ts#L73-L92).

## Acceptance

- [ ] Project `buyer` from `$customerId`, join on `buyer`, then separately join on a grouped string `_id`. Reject old source keys, a discarded key on one alternative, dotted components and fields from the wrong scope. Check current-row preservation and object alternatives.
- [ ] Verify an array filter can inspect a child through an element condition. Direct `matches.displayName` stays invalid until unwind. Default unwind drops the unmatched parent, preservation keeps it with an absent key, and two matches produce two rows. Keep independent totals safe from duplication.
- [ ] A wrong returned display name reports `matches.0.displayName`, `matches.0.display_name` and the outer row index. Projecting the array away skips its validation. Compare malformed missing keys with native output, check both consumers, repeated reads and cleanup on failure or early exit.

## Comments
