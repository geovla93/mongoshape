# 003 · Preserve optional and nullable output aliases

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 003 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat b5109ad..HEAD -- src/collection/aggregate.ts test/consumer/types.ts plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Account for adjacent changes from completed plans and preserve existing work. The index was created after the audit commit.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P1 | M | MED | bug | [001](001-consumer-typecheck.md), [002](002-projection-id-flags.md) | `b5109ad` · 2026-12-24 |

## Why this matters

When a single projection property chooses between a required string and an optional or nullable string, the compiler currently allows `row.label.toUpperCase()` without narrowing. The selected path may be absent or have value `null`. A choice between a number and a string can also let a later `match` use a value that one branch rejects at construction. Preserve the alternatives throughout the pipeline.

## Current state

`GLOSSARY.md:49–55,97–99` distinguishes a missing optional field from a nullable field and describes an output alias as the name given to a copy. `README.md:252` says missing or null parents omit copied leaves. `src/collection/aggregate.ts:995–1009` already calculates the concrete runtime flags correctly.

~~~ts
const optional =
  copied.isOptional ||
  resolved.parents.some((parent) => parent.isOptional || parent.isNullable)
~~~

`AliasFieldFor` (lines 357–378) distributes over references. `PipelineProjectShape` at lines 391–398 puts the resulting union in one field slot.

~~~ts
type PipelineProjectShape<S extends FieldShape, A, Root extends boolean = true> = A extends unknown
  ? S extends unknown
    ? Simplify<
        ProjectedTop<S, A, Root> &
          NestedProjectFields<S, A, Root> & { [K in AliasKeys<S, A>]: AliasField<S, A[K]> }
      >
    : never
  : never
~~~

`src/field-model.ts:162–190` tests `IsOptional<S[K]> extends true` and `IsNullable<F> extends true`. Mixed flags produce `boolean`, which fails both tests. `AllBranchFilter` in `src/collection/aggregate.ts:481–482` checks alternatives only when the shape itself is a union. The test at `test/consumer/types.ts:1662–1668` already covers two whole projection objects. The case here has a choice inside one property.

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

**Keep unchanged** `src/field-model.ts`, read and write types, runtime mapping, validation, supported reference syntax, sort limits and changes to accumulator inference. Preserve the existing single-flag checks on `project`. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/003-conditional-aliases`. Keep a single logical change. If asked to commit, use an imperative subject such as “Preserve optional and nullable output aliases”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Prove each missing guarantee

Add a compile-only block in `test/consumer/types.ts` near the copied leaf cases at lines 1831–1838. Bind a new definition to the existing `nativeDb` with `id: objectId("_id")`, `customerId: string("customer_id")`, `nickname: string().optional()`, `note: string().nullable()`, `amount: number()` and `shipping: object({ city: string() }).nullable().optional()`.

Use an unresolved `declare const chooseAlias: boolean`. Build separate projections with `id: 0` and `label: chooseAlias ? "$customerId" : "$nickname"`, then repeat with `"$note"` and `"$shipping.city"` as the second reference. Require the respective label access types `string | undefined`, `string | null` and `string | undefined`. Put negative assertions on unguarded string operations inside a loop so an unchecked array index cannot cause the error. For `"$customerId"` versus `"$amount"` reject `match({ label: 5 })` but permit `sort({ label: 1 })`.

**Verify** `pnpm exec tsc -p tsconfig.consumer.json --pretty false` should fail at the new exact-type checks with TS2322 and report unused negative directives (TS2578). Compare with a clean `pnpm run typecheck:consumer` baseline taken before adding the block.

### 2. Keep alternatives at the shape level

Inside `aggregate.ts` add a private type helper for expanding union-valued output fields into distinct shapes. Call it for the alias keys only after constructing one projection shape. Keep the existing outer distribution over incoming `S` and whole specification `A` so unrelated branches are never mixed.

For a concrete output shape, select only alias keys whose field descriptor is a union using the existing `IsUnion`. Return the original shape immediately if there are none. Otherwise pick one such key, distribute over its field descriptor with a separate generic type parameter and rebuild the shape with that single slot replaced in a mapped type. Continue with the remaining ambiguous keys. Use a finite key set and a fast path for broad generic shapes. Keep singleton field descriptors intact, including children, element types and literal choices. A single `oneOf` field with a union of values is one descriptor.

Ensure each concrete shape is converted to a document independently. If `DocumentOf<S>` combines required and optional halves of different branches, introduce a distributive query row helper local to `aggregate.ts` for both `AsyncIterable` and `toArray`. Preserve `AllBranchFilter` and `FilterPathsEveryBranch`. Avoid changing how the whole library models optional fields.

**Verify** `pnpm run typecheck:consumer && pnpm typecheck` must exit 0. Verify the three access types and the incompatible `match` are checked without casts. `pnpm exec tsc -p tsconfig.consumer.json --extendedDiagnostics` must exit 0 without TS2589 or TS2590.

### 3. Protect repeated projections and independent choices

Add a second copy, `project({ renamed: "$label" })`, to the optional case. Check that `renamed` may still be absent and can be narrowed. Add a case with two independent choices, one optional and one nullable, and assert both fields separately on the same row. Test an async iteration variable as well as an array element. Verify a conditional reference to two required strings still gives a required string. Retain the whole-object tests, including mapped nested document and array copies.

**Verify** `pnpm run typecheck:consumer` exits 0. `pnpm exec vitest run test/lookup.test.mjs -t 'copies whole documents|validates the actual row against a copied'` passes both existing runtime cases.

## Test plan

Mirror `test/consumer/types.ts:1649–1668,1698–1733,1831–1838`. Check presence with `"label" in row` for the optional case and explicit null narrowing for the nullable case. Use an exact check on the property and a negative assertion on a required-string assignment. The real database test at `test/lookup.test.mjs:5603–5665` exercises an absent parent, a null parent, a present copy and the original stored names. Keep those runtime assertions intact.

## Done criteria

- [ ] `pnpm run typecheck:consumer` passes for all three conditional references, two independent aliases and the negative downstream filter.
- [ ] `pnpm exec vitest run test/lookup.test.mjs -t 'copies whole documents|validates the actual row against a copied'` passes.
- [ ] `pnpm exec tsc -p tsconfig.consumer.json --extendedDiagnostics` completes without complexity or depth diagnostics.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 003 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if a branch vanishes, a required sibling becomes optional, a copied nullable leaf is treated as absent, or the solution needs a global change to `DocumentOf`. Stop on combinatorial compiler failures or regressions in the existing editor completion tests. Do not mask failures with `any`, a broad record, or by rejecting all conditional references.

## Maintenance notes

Keep shape expansion limited to genuinely ambiguous output descriptors. Inspect compiler cost when adding additional copy forms. The same attention to conditional descriptors applies to numeric accumulators. Preserve any union-selection utility needed by projection inference if sort checks are later moved to a shared module.
