# Resolve an equality join on the originating binding

Status: resolved
Type: task
Blocked by: expansion/04

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [expansion/04 · Verify group and array behavior across the five extensions](../../expansion/issues/04-combined-contracts.md).

Carry the frozen schema snapshot through [binding](../../../src/index.ts#L228-L254), [collection creation](../../../src/collection/collection.ts) and aggregation. Implement a working equality join with mapped full rows.

## Acceptance

- [x] Bind the same definitions to two databases. Mutate the caller schema and saved specification after capture. Each query must stay on its original handle and use its captured stored names. Preserve schema-only public keys and existing consumers.
- [x] Verify string and ObjectId joins, including a self-join of required `managerId` to `id`. Probe schema, local and foreign completions and reject mismatches, bad options, widened aliases and collisions in TS and JS as applicable.
- [x] Seed zero, one and two matches. Compare by customer ID with a native aggregate, preserving all parents and both BSON IDs. Capture one aggregate per consumption, exact operands and caller session. Preserve the independent unjoined branch.
- [x] Compare compiler diagnostics for small and wide bindings with unrelated queries included. Record instantiations and check time. Inspect installed declarations for leaked driver methods or recursive collection types.

## Answer

Implemented `$lookup` on the originating database binding. The binding captures each schema key, collection name and frozen field shape; aggregate branches keep that registry and their current row shape separately. Lookup accepts exact `from`, `localField`, `foreignField` and `as` properties, resolves both application paths, requires matching required non-nullable string or ObjectId fields, rejects unsupported kinds and alias collisions, maps stored names, and validates each full foreign document in the resulting array. The executable aggregate builder exposes the stage; the restricted facet builder still omits it.

Added public consumer coverage for string and ObjectId self-joins, reshaped rows, complete valid alternatives and independently authored inferred row expectations. Invalid schema keys, stored-only names, mismatched and optional paths, widened or colliding aliases, extra options and alternatives containing an invalid pair are rejected. Editor probes verify schema-key, local-field and foreign-field suggestions are scoped by the current join choices. Replica-set coverage checks zero, one and two matches, native aggregate parity, BSON IDs, exact stored operands, caller session, one command per consumption, mutable schema and input capture, independent parent branches, and two bindings over the same definitions in separate databases. README documents usage and foreign-key indexing.

Verification on 2026-12-28 with Node 26.15.1, pnpm 12.10.1, TypeScript 5.9.3, MongoDB driver 8.0.0 and the isolated MongoDB 8.0 replica set:

- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false check` — passed lint, format, source types and consumer types in NodeNext and bundler modes.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false build` — passed; installed declarations were inspected for the lookup row, and no driver collection/cursor methods or recursive collection handles leaked into the public API.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false test` — passed 222 tests across 2 files, including installed-package compilation, editor completion checks and replica-set behavior.

Repeated TypeScript 5.9.3 diagnostics used two lookup branches plus unrelated `find` queries in each fixture. The small binding has 12 numeric fields plus the join key; the wide binding has 80 numeric fields plus the join key.

| Fixture | No lookup instantiations | No lookup check time | Two lookup branches instantiations | Lookup check time |
| --- | ---: | --- | ---: | --- |
| Small | 148,747 | 0.88, 0.90 s | 153,828 | 0.84, 0.84 s |
| Wide | 259,247 | 0.87, 0.88 s | 272,556 | 1.22, 0.96 s |

The fixture script is `/private/tmp/mongoshape-expansion-bench/run-lookup.mjs`; timings vary, so instantiations are the steadier comparison. The no-lookup control uses the same current checkout and fixture dimensions.

## Comments

- 2026-12-28: Claimed on `expansion/lookup`, based on `integration/expansion` at `4f8e915`.
- 2026-12-28: Merged integration tip `7568302`, preserved its facet stage factoring and kept lookup outside the restricted facet builder. Resolved after the checks and evidence above passed.
- 2026-12-28: Claimed a post-review correction on `expansion/review` at `c77ee37`. Restricted both lookup operands to top-level application fields in the public types and JavaScript construction path. Lookup type pairs are now partitioned by scalar kind and require each current-row alternative to support the selected pair; output alias checks inspect every row alternative. Added required nested-path, stored `_id.component`, and one-alternative alias-collision controls. `pnpm check`, `pnpm build`, and all 226 package tests passed.
