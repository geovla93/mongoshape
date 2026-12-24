# 008 · Resolve declared _id fields by their stored mapping

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 008 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat 16ca171..HEAD -- src/collection/aggregate.ts test/consumer/types.ts test/lookup.test.mjs plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Preserve existing work. The baseline includes the single-flag check and conditional output types from plans 002–004.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P2 | S | MED | bug | [001](001-consumer-typecheck.md), [002](002-projection-id-flags.md) | `16ca171` · 2026-12-24 |

## Why this matters

A collection may declare both `id: objectId("_id")` and `_id: string("legacy")`. The first is its root ID. The second is an ordinary application field. `findOne` and the type checker allow selecting the second field but the aggregation runtime rejects the same selection. Conversely, `project({ _id: 0, amount: 1 })` on that shape incorrectly typechecks even though those are two ordinary fields with mixed modes.

## Current state

`GLOSSARY.md:29–35` distinguishes application field names and stored names. `README.md:245–252` uses the declared name for the root ID and the group key. `src/field-model.ts:192–200` defines `RootKey` by effective stored name. `src/collection/projection.ts:230–232` uses the same lookup as the pipeline.

~~~ts
const idKey = Object.entries(fields).find(
  ([key, field]) => (field.storedName ?? key) === "_id",
)?.[0]
~~~

`src/collection/aggregate.ts:909–922,963–982` resolves the root correctly and checks mixed modes, then rejects any literal `_id` selection on a differently named root. With a driver double, the direct read mapped to `{ _id: 0, legacy: 1 }`. Both the initial pipeline selection and a selection after dropping `id` threw at `project._id`.

~~~ts
if (Object.hasOwn(selected, "_id") && idKey !== "_id") {
  inputError(
    "project._id",
    "unsupportedProjection",
    "application field name for the root ID",
    "stored field name",
~~~

The type-level `ProjectHasMixedModes` at lines 275–280 exempts the spelling `"_id"` alongside `RootKey<S>`. Both consumer compiler modes accept a mixed projection in either direction. The ID-only fallback in `HasInclusion` at lines 319–333 repeats the spelling check after restricting keys to the actual root.

~~~ts
Extract<A[Exclude<keyof A, RootKey<S> | "_id">], 0> extends never
~~~

Existing coverage at `test/consumer/types.ts:1633–1645` and `test/lookup.test.mjs:5591–5648` handles a missing application `_id` and a true root `_id`. Neither case declares a separate ordinary application `_id`. The current `ProjectionArgBranch` at `src/collection/aggregate.ts:247–260` calls `HasAmbiguousProjectFlag` after the mode check. Preserve that check and the complete projection alternatives at `test/consumer/types.ts:1757–1797`.

Use the existing `Equal` type in `test/consumer/types.ts:463–466` with `Awaited<typeof rows>` assertions and paired `@ts-expect-error` calls. Keep the public `mongoshape` import. Use the installed `api`, suite database `first` and command spies for Vitest. Follow `test/lookup.test.mjs:5650–5654`.

~~~js
const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
await bound.aggregate().project({ id: 0, "embedded.label": 1 }).toArray()
expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([
  { $project: { _id: 0, "embedded.label": 1 } },
])
~~~

Use two-space indentation and double quotes. The single-property numeric flag check in the prerequisite should remain in effect.

## Commands you will need

Run from the repository root with Node 26.15.1 or a compatible supported version and pnpm 12.10.1. The repository uses ESM, TypeScript 5.9.3 for local checks and the application's MongoDB driver. For runtime tests set `MONGODB_URI` privately to an isolated, writable replica set. The suite packs the library, installs it in temporary applications and creates and drops test databases. Leave `MONGOSHAPE_RELEASE_TARBALL` unset so it exercises the current checkout.

| Purpose | Command | Expected result |
|---|---|---|
| Prepare a fresh checkout if needed | `pnpm install --frozen-lockfile` | Exit 0, lockfile unchanged |
| Source types | `pnpm typecheck` | No diagnostics |
| Consumer contracts | `pnpm run typecheck:consumer` | Both NodeNext and bundler pass without emitting files |
| Lint and style | `pnpm lint && pnpm format:check` | No warnings or format differences |
| Combined checks | `pnpm check` | Exit 0 |
| Package | `pnpm build` | Exit 0, `dist/index.js` and `dist/index.d.ts` produced |
| Installed package tests | `pnpm test` | Exit 0, all tests pass |

## Scope

**Allowed edits** `src/collection/aggregate.ts`, `test/consumer/types.ts`, `test/lookup.test.mjs` and the assigned status row in `plans/README.md`.

**Keep unchanged** Collection name rules, field map creation, read projections, writes, `RootKey` itself, grouping output format and the reservation of `_id` for new output aliases. Preserve existing behavior for collections declaring only `id: objectId("_id")`. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/008-declared-underscore-id`. Keep a single logical change. If asked to commit, use an imperative subject such as “Resolve declared _id fields by their stored mapping”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Capture the accepted definition and failing projection

In `test/lookup.test.mjs` add “projects a declared legacy _id field” beside the root ID projection tests. Use an isolated collection with `id: api.objectId("_id")`, `_id: api.string("legacy")` and `amount: api.number()`. Seed via the driver with the stored ObjectId, a string under `legacy` and a number. Check `findOne({}, { projection: { id: 0, _id: 1 } })` returns only the legacy string under `_id`. Require the same application row from `aggregate().project({ id: 0, _id: 1 })`. Spy on the pipeline to check `{ $project: { _id: 0, legacy: 1 } }`.

**Verify** `pnpm exec vitest run test/lookup.test.mjs -t 'projects a declared legacy _id field'` must initially fail with `unsupportedProjection` on `project._id` after the direct read passes.

### 2. Make mode checks follow the actual root

Create a matching definition using `nativeDb` in `test/consumer/types.ts`. Assert `{ _id: string }[]` for dropping `id` and including `_id`, `{ id: ObjectId, _id: string }[]` for selecting only `_id` with normal root retention and `{ id: ObjectId, amount: number }[]` for excluding `_id` alone. Add negative assertions on `{ _id: 0, amount: 1 }`, `{ _id: 1, amount: 0 }` and a second stage `.project({ id: 0 }).project({ _id: 0, amount: 1 })`. Also reject an attempted new alias `{ _id: "$amount" }` and the ambiguous flag `{ _id: zeroOrOne }` using the existing declaration at line 148.

In `aggregate.ts` use the actual `RootKey<S>` in both ordinary-key exclusions of `ProjectHasMixedModes`. In the root-only fallback of `HasInclusion` use `RootIdKeys<S, Root>`. Keep nested projections rootless. Preserve the literal reserved-name checks on copy aliases in `ValidProjectValue`, `AliasKeys` and runtime expression handling.

**Verify** Before the type change `pnpm exec tsc -p tsconfig.consumer.json --pretty false` must report TS2578 for the three mixed-mode directives only. After it, `pnpm run typecheck:consumer` must exit 0.

### 3. Permit flags on an explicitly declared field

Narrow the runtime `unsupportedProjection` check to cases where the selected name is `_id`, the root has another name or is absent, and the incoming shape has no own application field `_id`. Use `Object.hasOwn`. Leave flag mapping to `mapProjection`. Preserve the existing failure when the caller uses a stored spelling that is unavailable in the application.

Extend the test to cover `project({ id: 0 }).project({ _id: 1 })`, exclusion, a later `match` mapped to `legacy` and a new `group({ _id: "$_id" })` whose input maps to `"$legacy"`. Verify an attempted copy to the reserved alias and a mixed-mode projection both fail before a driver call.

**Verify** `pnpm exec vitest run test/lookup.test.mjs -t 'projects a declared legacy _id field|keeps root ID inclusion modes|rejects sibling reads'` must pass all three cases. `pnpm run typecheck:consumer` must exit 0.

## Test plan

Cover the three separate meanings of `_id` using a true root, an ordinary mapped application field and an undeclared stored spelling. Include the exact result shape and driver projection. Test alias reservation separately from numeric flags. Use `test/lookup.test.mjs:5591–5676` to retain the group's own `_id` and the nested ID regression checks.

## Done criteria

- [ ] `pnpm run typecheck:consumer` accepts the valid shapes and rejects mixed modes and forbidden copies.
- [ ] `pnpm exec vitest run test/lookup.test.mjs -t 'projects a declared legacy _id field|keeps root ID inclusion modes'` passes.
- [ ] `git diff --exit-code -- src/index.ts src/field-model.ts src/collection/projection.ts` exits 0 from a clean baseline.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 008 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if the same collection definition is now rejected by `collection` or by regular reads, if exposing the declared field also accepts an undeclared stored spelling, or if reserving new `_id` aliases would have to change. Coordinate any type-level changes with the other projection plans.

## Maintenance notes

This plan treats existing field mappings as authoritative. Keep the reserved name check for brand-new aliases separate from root retention. Recheck mixed modes whenever stage output can lose or acquire a root, including regrouping after a projection.
