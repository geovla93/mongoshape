# Check reusable inserts, updates and deletes

Status: resolved
Type: task
Blocked by:

[Specification](../spec.md) · [Delivery map](../map.md)

Make the same reusable argument checks effective across all six write methods. Start from the [collection signatures](../../../src/collection/collection.ts) and [parent guards](../../../src/collection/update-guards.ts).

## Acceptance

- [x] Compare an insert input with a full read. A defaulted field can be omitted on insert. Check both single and ordered batch calls, including a bad saved array element or hidden extra key late in the batch. Verify no partial submission on validation failure and ordered driver ObjectIds on success.
- [x] Check insert completions, legal update operators, guarded dotted paths, and filter suggestions on both delete methods. Cover required, optional and nullable fields, `$set`, `$unset` and `$inc`. Reject root ID changes, unknown paths, incompatible scalar kinds and conflicting paths.
- [x] Reuse a returned filter in updates and deletes. Exercise omitted versus explicitly undefined values, null, false, zero and empty strings on corresponding fields. Reject empty single-write filters and an unconditioned alternative at runtime. Preserve intentional empty multi-write filters, acknowledgements and unrelated stored data.
- [x] Compare stored paths and counts with the native driver. Prove no insert defaults on updates, unchanged session ownership and preserved partial driver errors. Correct any mismatch across sibling methods.

## Comments

- 2026-12-28: Reviewed the public write methods and existing type/runtime coverage. The replica-set suite already verifies insert preflight before writes (including late batch failures), returned ordered driver IDs, partial updates, legal operators, nested guards, saved filters, empty single-write rejection, intentional empty multi-write filters, acknowledgements, sessions and driver error identity. No runtime discrepancy was found.
- Added installed editor probes for `$push` values and both delete filters. `deleteOne` and `deleteMany` suggest application field names and omit stored names. At the `$push` value position, TypeScript suggests the current literal `sale`, but it does not offer sibling choice `vip`; at the `$push` path position, it does not offer the legal `tags` path. An attempt to add the broad update type as a contextual intersection broke existing guard diagnostics and was reverted. This editor acceptance remains open pending a fix that preserves exact write checks and nested-guard diagnostics.
- 2026-12-28: Added a separate update context type for editor guidance while keeping the generic exactness, path-conflict, non-empty update and nested-parent guard checks. The installed TypeScript language service now completes `$set`, `$unset`, `$inc`, `$push`, `$addToSet`, operator-specific paths and literal values. The existing diagnostic probe still reports the nested update path and required parent condition. Insert literals also complete in the built consumer package.

## Answer

The write contracts remain exact for inline, saved and returned inputs. The change separates a contextual update shape from the non-empty update argument so editor completions do not depend on inferred generic type parameters; the consuming argument still passes the existing exact, path-conflict and parent-guard checks.

Evidence collected with the pinned pnpm toolchain and isolated replica set:

- Toolchain: Node 26.15.1, pnpm 12.10.1, TypeScript 5.9.3, MongoDB driver 8.0.0, isolated MongoDB replica set 8.0.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false check` — passed (lint, formatting, package and both consumer module-resolution checks).
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false build` — passed.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false test` — passed, 2 test files and 218 tests.
- Installed editor probes in `test/editor/editor.ts` and `test/release-editor.mjs` verify insert literal completion; all five legal update operators; operator-specific update paths; `$addToSet` scalar literal completion; and mapped field suggestions on `deleteOne` and `deleteMany`. The existing negative diagnostics retain their nested path and parent-condition explanation.

Existing cases in `test/lookup.test.mjs` cover inserts, batch validation before submission, ordered IDs, updates, guarded dotted paths, deletes, empty-filter handling, acknowledgements, sessions and driver error propagation. Existing call-site cases in `test/consumer/types.ts` cover optional/nullable requirements, `$set`, `$unset`, `$inc`, `$push`, incompatible kinds, conflicts, exact saved arguments and parent guards. Editor probes are in `test/editor/editor.ts` and `test/release-editor.mjs`.
