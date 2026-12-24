# 006 · Enforce the 32-key sort limit on document reads

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 006 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat b5109ad..HEAD -- src/collection/read-options.ts src/collection/aggregate.ts test/consumer/types.ts test/lookup.test.mjs README.md plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Account for adjacent changes from completed plans and preserve existing work. The index was created after the audit commit.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P2 | S | LOW | bug | [001](001-consumer-typecheck.md) | `b5109ad` · 2026-12-24 |

## Why this matters

A 33-key sort passed the source type checker and reached both driver methods in controlled calls. The aggregation API rejected that same sort. MongoDB [limits cursor sorts to 32 keys](https://www.mongodb.com/docs/manual/reference/method/cursor.sort/#limits). Catch the error while building `find` or awaiting `findOne` so callers receive the normal input error and no driver operation starts.

## Current state

`README.md:170–188` promises early sort validation and caller order. `GLOSSARY.md:33–39` defines field paths and scalar fields. `src/collection/collection.ts:230,343` calls `validateReadOptions` for both methods. In `src/collection/read-options.ts:166–200`, the shared `mapSort` already counts own keys, including hidden ones, before processing descriptors.

~~~ts
if (operation === "aggregate" && sortWidth > 32)
  inputError(
    "sort",
    "invalidSortWidth",
    "1 to 32 sort paths",
    `${sortWidth} paths`,
    undefined,
    operation,
  )
~~~

The type check for reads, `SortValueValid` at `src/collection/read-options.ts:41–57`, tests nonempty alternatives, scalar keys and directions. The aggregation type at `src/collection/aggregate.ts:37–65` already counts keys per alternative.

~~~ts
type SortAlternativeValid<S extends FieldShape, A> = A extends object
  ? [RequiredSortKeys<A>] extends [never]
    ? false
    : AtMostThirtyTwoSortKeys<SortKeys<A>> extends false
      ? false
~~~

`test/consumer/types.ts:87–124` defines a 32-key sort with literal flags, but its extra `id: 1` in `width33Sort` can widen to `number`. Preserve that literal when testing the width. The runtime baseline at `test/lookup.test.mjs:5373–5405` covers aggregation.

Match Vitest’s installed-package tests in `test/lookup.test.mjs`. Use the existing `api` from the installed application, the suite’s isolated `first` database for integration cases and `vi.spyOn` where zero driver calls matter. Follow the pattern at lines 801–812.

~~~js
expect(() => bound.find({}, options)).toThrow(api.MongoShapeValidationError)
await expect(bound.findOne({}, options)).rejects.toBeInstanceOf(api.MongoShapeValidationError)
~~~

Use two-space indentation, double quotes and trailing commas. Keep local TypeScript imports in ESM `.js` form.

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

**Allowed edits** `src/collection/read-options.ts`, `src/collection/aggregate.ts`, `test/consumer/types.ts`, `test/lookup.test.mjs`, `README.md` and the assigned status row in `plans/README.md`.

**Keep unchanged** Paging bounds, key ordering, direction coercion, filter syntax, cursor execution and aggregation output inference. Keep the existing Map representation and `invalidSortArgument` editor diagnostic. Limit README changes to sorting. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/006-read-sort-limit`. Keep a single logical change. If asked to commit, use an imperative subject such as “Enforce the 32-key sort limit on document reads”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Isolate the 32/33 boundary

In `test/consumer/types.ts` keep `width32Sort` and use `as const` on the whole `width33Sort` object so width is the sole invalid input. Accept the former for `wideSortOrders.find({}, { sort: width32Sort })` and `findOne`. Add separate negative assertions on their 33-key counterparts and keep the aggregate assertion. Check a union of two legal sorts whose combined keys exceed 32 remains valid. Check a union containing one too-wide alternative fails.

In `test/lookup.test.mjs` add “limits document sorts to 32 keys” near the malformed sort tests at line 779. Use a collection containing an ID plus 32 numeric fields, and seed a complete row as at line 5373. Run successful 32-key reads first. Then spy on `api.Collection.prototype.find` and `findOne` for 33 keys. Assert a synchronous `find` failure and an asynchronous `findOne` rejection with the correct operation, `phase: "input"`, `path: "sort"` and `reason: "invalidSortWidth"`. Require no driver calls.

**Verify** `pnpm exec tsc -p tsconfig.consumer.json --pretty false` should show unused new negative assertions before the fix. Run the new Vitest case before adding the expected-error directives if you want to observe its pre-fix failure. The suite compiles consumer fixtures during setup.

### 2. Apply one width rule across the APIs

Remove the operation restriction on the existing runtime width guard. Preserve the empty-sort check, mapped path errors and input order.

Move the private type utilities for counting concrete sort keys to `read-options.ts`. Keep `SortKeys` and `AtMostThirtyTwoSortKeys` with their necessary union helpers and expose one internal width predicate for a single alternative. Import that type in `aggregate.ts` alongside `mapSort`. Avoid a reverse import into `read-options.ts`. Keep any generic union utilities still used by filter or projection types in `aggregate.ts`. Apply the predicate inside the existing distributive branch of `SortValueValid` and inside `SortAlternativeValid`. Ignore keys representing an absent alternative, preserve legitimate optional sorts and avoid counting the combined key set of separate alternatives.

**Verify** `pnpm run typecheck:consumer && pnpm typecheck` exits 0. `pnpm exec vitest run test/lookup.test.mjs -t 'limits document sorts|invalid sort and paging inputs|malformed sorts'` passes all three selected cases.

### 3. Document and protect sort ordering

Update `README.md` under “Sort and page a read” with the 1–32 scalar path range for both methods. Preserve the recommendation for a unique tie-breaker. Keep the existing example where sorting uses a field omitted by the projection.

**Verify** `rg -n '32' README.md` shows the document-read and aggregation limits. `pnpm exec vitest run test/lookup.test.mjs -t 'priority for mapped|preserves mapped sort priority|reports the first sort error'` passes the ordering and error-precedence tests.

## Test plan

Model the TypeScript checks on `test/consumer/types.ts:121–124,154–167`. Model runtime validation on `test/lookup.test.mjs:779–813` and the aggregate width fixture. Include both public reads with 32 and 33 paths and a legal union. Assert `Map` ordering continues to work for integer-looking stored names. No added implicit tie-breaker.

## Done criteria

- [ ] `pnpm run typecheck:consumer` passes with a literal 33-key object rejected by all three APIs.
- [ ] `pnpm exec vitest run test/lookup.test.mjs -t 'limits document sorts|invalid sort and paging inputs'` exits 0.
- [ ] `rg -n 'operation === "aggregate" && sortWidth' src/collection/read-options.ts` returns no matches.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 006 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if a valid 32-key sort is rejected, if the only failure is a widened direction, if the type check breaks valid unions or if error paths or Map priority change. Coordinate any edits to a generic union helper with other work in `aggregate.ts`.

## Maintenance notes

Keep counting keys per sort alternative. `find` is lazy but validates options synchronously. A rejected `findOne` promise is its own contract. Review the matching boundary tests before adopting a different server limit or changing driver sort serialization.
