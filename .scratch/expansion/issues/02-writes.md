# Check reusable inserts, updates and deletes

Status: open
Type: task
Blocked by:

[Specification](../spec.md) · [Delivery map](../map.md)

Make the same reusable argument checks effective across all six write methods. Start from the [collection signatures](../../../src/collection/collection.ts) and [parent guards](../../../src/collection/update-guards.ts).

## Acceptance

- [ ] Compare an insert input with a full read. A defaulted field can be omitted on insert. Check both single and ordered batch calls, including a bad saved array element or hidden extra key late in the batch. Verify no partial submission on validation failure and ordered driver ObjectIds on success.
- [ ] Check insert completions, legal update operators, guarded dotted paths, and filter suggestions on both delete methods. Cover required, optional and nullable fields, `$set`, `$unset` and `$inc`. Reject root ID changes, unknown paths, incompatible scalar kinds and conflicting paths.
- [ ] Reuse a returned filter in updates and deletes. Exercise omitted versus explicitly undefined values, null, false, zero and empty strings on corresponding fields. Reject empty single-write filters and an unconditioned alternative at runtime. Preserve intentional empty multi-write filters, acknowledgements and unrelated stored data.
- [ ] Compare stored paths and counts with the native driver. Prove no insert defaults on updates, unchanged session ownership and preserved partial driver errors. Correct any mismatch across sibling methods.

## Comments

- 2026-12-28: Reviewed the public write methods and existing type/runtime coverage. The replica-set suite already verifies insert preflight before writes (including late batch failures), returned ordered driver IDs, partial updates, legal operators, nested guards, saved filters, empty single-write rejection, intentional empty multi-write filters, acknowledgements, sessions and driver error identity. No runtime discrepancy was found.
- Added installed editor probes for `$push` values and both delete filters. `deleteOne` and `deleteMany` suggest application field names and omit stored names. At the `$push` value position, TypeScript suggests the current literal `sale`, but it does not offer sibling choice `vip`; at the `$push` path position, it does not offer the legal `tags` path. An attempt to add the broad update type as a contextual intersection broke existing guard diagnostics and was reverted. This editor acceptance remains open pending a fix that preserves exact write checks and nested-guard diagnostics.

## Answer

The existing runtime and type contracts met the write behavior cases in the reviewed baseline; no source behavior change was needed. This ticket remains open because the new installed editor probes expose a `$push` completion gap.

Evidence collected with the pinned pnpm toolchain and isolated replica set:

- `pnpm check` — passed (lint, formatting, package and both consumer module-resolution checks).
- `pnpm build` — passed.
- `pnpm test` — passed, 2 test files and 215 tests. The full run completed before the final delete-filter probe edit; the final focused invocation selected the same 215 tests and passed after the probe edit.
- Installed editor checks verify mapped application field suggestions on both `deleteOne` and `deleteMany`, and currently expose only the typed literal `sale` at the `$push` value position. They do not suggest the `tags` path at the `$push` path position or the alternate literal `vip` at the value position.

Existing cases in `test/lookup.test.mjs` cover inserts, batch validation before submission, ordered IDs, updates, guarded dotted paths, deletes, empty-filter handling, acknowledgements, sessions and driver error propagation. Existing call-site cases in `test/consumer/types.ts` cover optional/nullable requirements, `$set`, `$unset`, `$inc`, `$push`, incompatible kinds, conflicts, exact saved arguments and parent guards. New editor probes are in `test/editor/editor.ts` and `test/release-editor.mjs`.
