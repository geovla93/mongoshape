# 004 · Keep Decimal128 in conditional sum results

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 004 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat b5109ad..HEAD -- src/collection/aggregate.ts test/consumer/types.ts plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Account for adjacent changes from completed plans and preserve existing work. The index was created after the audit commit.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P1 | M | MED | bug | [001](001-consumer-typecheck.md), [003](003-conditional-aliases.md) | `b5109ad` · 2026-12-24 |

## Why this matters

A report choosing between a number field and a Decimal128 field in a single `$sum` infers `total: number` for either selection. TypeScript accepts `row.total.toFixed(2)` even when the validated row contains a Decimal128 instance. This also affects totals used as inputs to a second group. Keep the driver's BSON representation and require callers to narrow the alternatives.

## Current state

An accumulator combines documents in a group (`GLOSSARY.md:93–95`). `README.md:229` permits optional number sources and requires a Decimal128 field and its parents to be present and non-nullable. `src/collection/aggregate.ts:399–405` handles an entire set of references with one check.

~~~ts
type AccumulatorField<S extends FieldShape, E> = E extends { readonly $count: Record<never, never> }
  ? Field<"number", undefined>
  : E extends { readonly $sum: `$${infer P}` }
    ? FieldAtPath<S, P> extends { readonly kind: "decimal128" }
      ? Field<"decimal128", undefined>
      : Field<"number", undefined>
    : never
~~~

`FieldAtPath` distributes over paths at `src/collection/field-path.ts:14–27`. When the result includes a number field the entire union fails the decimal test. The runtime has already chosen a single source. At `src/collection/aggregate.ts:720,744–745` it constructs the correct descriptor.

~~~ts
defineOwn(mapped, name, { $sum: `$${resolved.storedPath}` })
defineOwn(output, name, new Field(decimal ? "decimal128" : "number", undefined))
~~~

`GroupShape` at lines 423–431 distributes over incoming shapes and whole group arguments. `SumPath`, `DecimalPathAllowed` and `ValidAccumulator` (lines 122–152,432–442) constrain valid sources. The prerequisite on conditional aliases adds a local helper for keeping alternative field descriptors in distinct shapes. Look for its use in `PipelineProjectShape`. Its expected contract is to expand nominated union-valued slots independently while leaving singleton fields alone.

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

**Keep unchanged** Runtime aggregation, BSON promotion, arithmetic, conversions, Decimal128 eligibility, grouping semantics, public exports, read projection inference and `$count` behavior. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/004-conditional-sums`. Keep a single logical change. If asked to commit, use an imperative subject such as “Keep Decimal128 in conditional sum results”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Reproduce the numeric type loss

Add a block to `test/consumer/types.ts` using its existing imports and `nativeDb`. Define a collection with `id: objectId("_id")`, `amount: number()`, `fee: number().optional()`, `price: decimal128("unit_price")` and `maybePrice: decimal128().nullable()`. Bind it with `mongoshape`. Create an unresolved boolean and a saved reference `const sumRef = choosePrice ? "$price" : "$amount"`.

Group with `{ _id: null, total: { $sum: sumRef }, rows: { $count: {} } }`. Use an exact check on the total property for `number | Decimal128` and on the count for `number`. Add a negative assertion on `row.total.toFixed(2)` in a loop and a positive `typeof row.total === "number"` branch with a Decimal128 assignment in the other branch.

**Verify** `pnpm exec tsc -p tsconfig.consumer.json --pretty false` must report TS2322 on the exact total and TS2578 at the unsafe call. The direct Decimal128-only case should already compile.

### 2. Infer each valid source independently

Extract a private conditional type with a naked path type parameter constrained to strings. Distribute over the inferred `P` before testing the resolved descriptor kind. Produce an individual number or Decimal128 field descriptor per path. Preserve the existing direct `$count` case and rejection of unsupported or unknown sources. Keep `SumReference` and the per-branch validity checks in force.

At the point where `GroupShape` constructs the result, apply the same private shape expansion used for ambiguous projection aliases to `GroupAccumulatorKeys<A>`. Restrict it to accumulator slots. Keep `_id` handling unchanged, including the existing nullable group-key union. This allows downstream `match` checks to see each possible numeric kind, and lets a later `group` infer the right result for each shape.

**Verify** `pnpm run typecheck:consumer && pnpm typecheck` exits 0. Check that the existing `test/consumer/arguments.ts:179–186,237–262` cases still pass without editing them.

### 3. Exercise composition and unsupported choices

Add a second group summing `"$total"` and a separate pipeline that first copies either `"$amount"` or `"$price"` into a common alias and then sums it. Require `number | Decimal128` through both. Verify each kind in a `for await` loop. Reject an unguarded downstream `match({ total: 3 })` on a mixed result and reject a reference that can pick `"$maybePrice"`. Check a choice between `"$amount"` and `"$fee"` yields only `number`. Preserve single paths, a union of complete group specifications, and `$count`.

**Verify** `pnpm run typecheck:consumer` exits 0. `pnpm exec vitest run test/lookup.test.mjs -t 'regroups scalar keys|Decimal128|decimal'` passes the selected cases. Run the full suite to cover installed declarations.

## Test plan

Model the type assertions on `test/consumer/types.ts:186–191,1685–1697` and the negative accumulator checks at `test/consumer/arguments.ts:207–224,237–262`. The existing runtime test at `test/lookup.test.mjs:6019–6049` verifies actual Decimal128 totals, prohibited nullable sources and rejected Long totals. Keep the value checks and supply the new compile-only coverage at the consumer boundary.

## Done criteria

- [ ] `pnpm run typecheck:consumer` verifies exact types for array rows, async iteration, regrouping and the projected source.
- [ ] `pnpm exec vitest run test/lookup.test.mjs -t 'regroups scalar keys|Decimal128|decimal'` passes.
- [ ] `git diff --exit-code -- src/field-model.ts src/collection/document.ts test/consumer/arguments.ts` exits 0 from a clean baseline.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 004 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if the alias expansion helper is missing or cannot preserve each incoming shape, if a nullable decimal becomes valid, if a single numeric field widens, or if a previously legal mixed path must be rejected to get a green check. Converting Decimal128 to a number is outside this plan.

## Maintenance notes

Every future accumulator needs both an eligibility check and an output type for each possible reference. Recheck scalar comparisons, repeated grouping, count typing and numeric precision when reviewing additions.
