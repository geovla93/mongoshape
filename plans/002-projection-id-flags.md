# 002 · Reject ambiguous ID flags in pipeline projections

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 002 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat b5109ad..HEAD -- src/collection/aggregate.ts test/consumer/types.ts plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Account for adjacent changes from completed plans and preserve existing work. The index was created after the audit commit.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P1 | S | LOW | bug | [001](001-consumer-typecheck.md) | `b5109ad` · 2026-12-24 |

## Why this matters

TypeScript 5.9.3 accepts `project({ id: flag, amount: 1 })` for a `0 | 1` flag and promises an ObjectId. With zero, the driver projection excludes the ID and the validated result contains just `amount`. An unguarded `row.id.toHexString()` can throw. The same issue affects a grouped `_id`. Apply the existing read projection policy to an ambiguous flag and keep complete object alternatives usable.

## Current state

`GLOSSARY.md:65–67,85–87` defines a projection as field selection and makes each stage’s output determine the fields a later stage can use. `README.md:245` says to use the declared application name for the root ID. `src/collection/aggregate.ts:221–226` distributes a conditional over each member of the flag union.

~~~ts
type ValidProjectValue<S extends FieldShape, K, V> = V extends 0 | 1
  ? number extends V
    ? never
    : K extends PipelinePathEveryBranch<S>
      ? V
      : never
~~~

`RetainedProjectKeys` at lines 336–340 then takes the keep-ID branch for `0 | 1`.

~~~ts
: RootKey<S> extends keyof A
  ? A[RootKey<S>] extends 0
    ? never
    : RootKey<S>
  : RootKey<S>
~~~

`src/collection/projection.ts:55–67` already checks each read flag with non-distributive comparisons `[P[K]] extends [0]` and `[P[K]] extends [1]`. `test/consumer/types.ts:737–739` rejects a widened ID on `find`. The pipeline tests at lines 1618–1634 and 1751–1756 cover literal IDs and a broad `number`, leaving the two-literal union untested. `test/lookup.test.mjs:5494–5535` covers concrete runtime projections.

Use the exported API from `"mongoshape"` in compile-only consumer fixtures. Keep the existing strict options, including `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. Follow `test/consumer/types.ts:463–466` for exact types.

~~~ts
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
const exact: Equal<typeof row, Expected | null> = true
void exact
~~~

Reuse `Equal` in that file. Put a short `// @ts-expect-error` immediately above each erroneous call, with a valid counterpart beside it. Never run the emitted `types.js`. Match the repository’s two-space indent, double quotes, trailing commas and semicolon-free TypeScript.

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

**Allowed edits** `src/collection/aggregate.ts`, `test/consumer/types.ts` and the assigned status row in `plans/README.md`.

**Keep unchanged** Runtime stage construction, declared ID mapping, group keys, reference-only unions, read projections, public exports and MongoDB options. Work only in type declarations above `createAggregate` and in the fixture. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/002-projection-id-flags`. Keep a single logical change. If asked to commit, use an imperative subject such as “Reject ambiguous ID flags in pipeline projections”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Capture the accepted but unsafe calls

In `test/consumer/types.ts` use the existing `zeroOrOne` declaration at line 148, `projectionDb` from line 769 and `qualifyingPaidTotals` from line 132. Place the cases near `widenedPipelineFlag`. Add separate negative assertions for an ID-only projection, a saved projection with `id: zeroOrOne` and `amount: 1`, and a function returning `{ _id: zeroOrOne, total: 1 } as const` used after grouping. Keep the two numeric flags on the other keys literal. Include one positive projection with `id: 0` and another with `id: 1`.

**Verify** `pnpm exec tsc -p tsconfig.consumer.json --pretty false` must report TS2578 at the three new directives before the fix. Resolve unexpected diagnostics first.

### 2. Check the whole flag within each specification

In `ProjectionArgBranch` or its value validator test the flag as a whole before `ValidProjectValue` distributes it. Reject a key whose possible values include both 0 and 1. Treat a single key mixing a numeric flag and a copy reference as ambiguous too. Preserve optional keys whose only value is `undefined` when TypeScript uses them to represent an absent key in another literal object. Retain the existing alias-name checks and the test for an empty projection.

Apply the check separately inside each complete specification branch. Leave `ProjectionArg` distribution over specification objects and `NoInfer` on `project` intact. Keep the distinction between an ID and ordinary fields based on `RootKey<S>`.

**Verify** `pnpm run typecheck:consumer && pnpm typecheck` must exit 0. No earlier negative directive may be removed or moved to an unrelated diagnostic.

### 3. Exercise whole alternatives and downstream stages

Add a conditional returning two complete literal objects, `{ id: 0, amount: 1 } as const` and `{ id: 1, amount: 1 } as const`. Verify `amount` is numeric, `id` requires an `"id" in row` check and `sort({ id: 1 })` fails on that query. Check both `toArray()` and `for await`. Add a negative assertion for a single `amount` property mixing `1` with `"$customerId"`. Preserve the existing case `{ id: 1, amount: 0 }`.

**Verify** `pnpm run typecheck:consumer` must exit 0 in both modes. `pnpm exec vitest run test/lookup.test.mjs -t 'keeps root ID inclusion modes'` must pass the selected case.

## Test plan

Mirror the positive and negative checks in `test/consumer/types.ts:1604–1668`. The regression should fail at `project` when a single property loses its selection information, while a function returning two full projections must still be accepted. Rerun the installed-package tests to exercise generated declarations and concrete driver mappings.

## Done criteria

- [ ] `pnpm run typecheck:consumer` passes with all three ambiguous-ID directives active and both literal projections accepted.
- [ ] `pnpm exec vitest run test/lookup.test.mjs -t 'keeps root ID inclusion modes'` passes.
- [ ] `git diff --exit-code -- src/collection/projection.ts src/field-model.ts` exits 0 from a clean baseline.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 002 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if a valid complete union, a saved alias-only projection or a literal ID inclusion with exclusions stops compiling. Avoid widening the result to an optional ID for all queries. If TypeScript flags an unrelated key, isolate the diagnostic in a one-line consumer call first.

## Maintenance notes

Review any new flag syntax against both read and pipeline projections. The API decision here is to reject ambiguous single-property flags consistently with `find` while preserving whole-object alternatives. A future change to accept them needs a result type and subsequent-stage checks for every possibility.
