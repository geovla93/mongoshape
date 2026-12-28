# Separate stage construction from query consumption

Status: resolved
Type: task
Blocked by: expansion/04

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [expansion/04 · Verify group and array behavior across the five extensions](../../expansion/issues/04-combined-contracts.md).

Separate [stage construction and execution](../../../src/collection/aggregate.ts#L484-L501) internally. Preserve the current public chain while supporting a builder with no terminal methods.

## Acceptance

- [x] Re-run the existing paid totals, ranked and qualifying branches. Preserve captured snapshots, six independent cursors for six consumptions, session identity, validation and close behavior. Keep the existing public executable query signatures compatible.
- [x] Give each internal branch a distinct origin and an initially empty stage list. Test that valid stage chains use current fields, preserve alternatives and leave the parent and siblings untouched. Verify construction performs zero driver I/O.
- [x] Test stage restrictions after multiple chained calls. A parent query, identity branch, promise or another callback’s structurally identical result cannot be accepted as a completed branch. Confirm the runtime identity check independently of static typing. Keep internal builders private.

## Answer

Separated private stage construction from query consumption. Executable aggregate queries wrap the same immutable field/stage builder and preserve their existing method signatures, snapshots, fresh cursor per consumption, session propagation, validation and cleanup behavior. Facet callback construction now creates a branch with a distinct origin and empty stages, exposes only the six allowed methods at every chain depth, and accepts only a nonempty descendant belonging to that callback. The helper is exported only from the internal source module for its tests; neither it nor its builder type is re-exported by the package root or present in installed declarations.

Added internal-boundary runtime checks for mapped current fields, one callback invocation, hidden consumption and unwind methods after chained calls, plus rejection of empty identity returns, a parent executable query, a promise, a structurally similar lookalike and a result from another callback. Existing replica-set aggregation coverage verifies snapshots, six consumptions and session identity; it now also asserts construction performs no aggregate driver call.

Verification on 2026-12-28 with Node 26.15.1, pnpm 12.10.1, TypeScript 5.9.3, MongoDB driver 8.0.0 and the isolated MongoDB 8.0 replica set:

- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false check` — passed lint, formatting, package types and consumer types in NodeNext and bundler modes.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false build` — passed before the internal facet boundary was added; the full test run rebuilt the final package successfully.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verify-deps-before-run=false test` — 221 tests passed across 2 files, including installed-package, editor and replica-set checks.

The public facet callback integration and its installed-consumer usage remain in issue 02.

## Comments

- 2026-12-28: Claimed on `expansion/branch`, based on `integration/expansion` at `4f8e915c501b9d16a86971c89c8169242071cb73`. Expansion issue 04 is resolved in the base.
- 2026-12-28: Resolved after the builder split, internal callback identity/restriction checks and full package verification passed. No public package-root test export was added.
- 2026-12-28: Claimed a post-review correction on `expansion/review` at `c77ee37`. Facet callback return types now require a staged branch, including every return alternative, and reject identity, promise, scalar, and broad alias-map forms. The runtime restricted proxy also masks forbidden methods through `in`, own-key enumeration, and property descriptors; allowed method descriptors return restricted wrappers. Added public consumer and descriptor-boundary controls. `pnpm check`, `pnpm build`, and all 226 package tests passed.
- 2026-12-28: Follow-up after `baf12d4`: callback argument and return inference remains intact while the mapped branch contract rejects both inline computed and saved broad string aliases. Added installed consumer controls for each form. The type-only consumer check passed.
- 2026-12-28: Final follow-up verification on `expansion/review` after `baf12d4`: `pnpm check`, `pnpm build`, and `pnpm test` passed; the package suite reports 226 tests across 2 files. The added broad-key controls cover inline computed callbacks and saved broad alias maps.
