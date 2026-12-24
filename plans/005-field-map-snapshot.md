# 005 · Validate and retain one field map snapshot

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 005 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat b5109ad..HEAD -- src/index.ts test/lookup.test.mjs plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Account for adjacent changes from completed plans and preserve existing work. The index was created after the audit commit.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P1 | S | LOW | bug | None | `b5109ad` · 2026-12-24 |

## Why this matters

A collection definition reads its caller’s field map three times. A getter returning a different mapping on the third access can make two application fields share one stored name after duplicate validation has passed. In an in-memory insert, the second value overwrote the first and both string validations succeeded. Capture the map once so each name and root invariant applies to the actual fields the collection will use.

## Current state

`GLOSSARY.md:17–19,29–31` defines one collection definition and a mapping between application and stored names. `src/index.ts:67–78` uses `Object.entries` to check each field, its target and sibling uniqueness. The embedded `object` constructor at lines 131–132 does this.

~~~ts
validateFieldMap(fields)
const snapshot = Object.freeze(Object.fromEntries(Object.entries(fields))) as Shape
~~~

`CollectionDefinition` at `src/index.ts:176–190` repeats the enumeration for root validation and storage.

~~~ts
validateFieldMap(fields)
for (const [key, value] of Object.entries(fields)) {
  const field = value
  const target = field.storedName ?? key
~~~

~~~ts
this.fields = Object.freeze(Object.fromEntries(Object.entries(fields))) as S
~~~

The insert mapping in `src/collection/insert.ts:173–174` writes directly by stored name.

~~~ts
const value = input[key]
output[stored] = prepareFieldValue(field, value, operation, path, storedPath)
~~~

The bug occurs during declaration. The insert operation has no way to recover a discarded value.

Match `test/lookup.test.mjs:285–335`. Use the installed `api` in the existing collection-definition block. Its snapshot test uses this pattern.

~~~js
const fields = { postalCode: api.string("postal_code") }
const address = api.object(fields)
fields.extra = api.string("postal_code")
~~~

Use the public constructors and `api.mongoshape`. Constructor failures use `TypeError`. Preserve the existing use of `Object.fromEntries` to retain unusual own keys. Use two spaces, double quotes and trailing commas.

## Commands you will need

Run from the repository root with Node 26.15.1 or a compatible supported version and pnpm 12.10.1. The repository uses ESM, TypeScript 5.9.3 for local checks and the application's MongoDB driver. For runtime tests set `MONGODB_URI` privately to an isolated, writable replica set. The suite packs the library, installs it in temporary applications and creates and drops test databases. Leave `MONGOSHAPE_RELEASE_TARBALL` unset so it exercises the current checkout.

| Purpose | Command | Expected result |
|---|---|---|
| Prepare a fresh checkout if needed | `pnpm install --frozen-lockfile` | Exit 0, lockfile unchanged |
| Source types | `pnpm typecheck` | No diagnostics |
| Lint and style | `pnpm lint && pnpm format:check` | No warnings or format differences |
| Combined checks | `pnpm check` | Exit 0 |
| Package | `pnpm build` | Exit 0, `dist/index.js` and `dist/index.d.ts` produced |
| Installed package tests | `pnpm test` | Exit 0, all tests pass |

## Scope

**Allowed edits** `src/index.ts`, `test/lookup.test.mjs` and the assigned status row in `plans/README.md`.

**Keep unchanged** Insert/update mappers, `Field` internals, default cloning and factory evaluation, schema binding, the TypeScript public surface, validation of ordinary data inputs and the rules for non-enumerable or symbol properties. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/005-field-map-snapshot`. Keep a single logical change. If asked to commit, use an imperative subject such as “Validate and retain one field map snapshot”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Reproduce the lost write at the public boundary

In `test/lookup.test.mjs` add a test titled “captures root field mappings once” next to the existing snapshot case. Use a normal `id: api.objectId("_id")` and `a: api.string("first")`. An enumerable getter for `b` returns `api.string("second")` on the first two accesses and `api.string("first")` thereafter. Count reads. Bind the definition through a minimal database double returning `{ insertOne }`, where `insertOne` is a Vitest spy resolving to `{ acknowledged: true }`. Supply a known ObjectId and distinct values for `a` and `b`. Assert the exact stored keys and values at the driver boundary, the returned ID and a single getter invocation. Add “captures embedded field mappings once” with an inner getter that changes on its second access.

**Verify** `pnpm exec vitest run test/lookup.test.mjs -t 'captures (root|embedded) field mappings once'` must fail on the original code. The original root mapping sends just one of the two stored strings. The embedded case can fail during the subsequent recursive validation.

### 2. Use the same frozen values for all checks

In `src/index.ts` create a private generic helper taking a field map and returning its type-preserving frozen snapshot. Read the original once with `Object.entries`, construct own data properties with `Object.fromEntries` and freeze the copy. Run `validateFieldMap` on that copy and return it. Keep the existing plain-object checks in `object` before capture. Use the helper in `object` and in `CollectionDefinition`. Count and validate the root on the returned copy and assign that very object to `this.fields`. Preserve the existing checks for unmodified ObjectId, duplicate names, invalid names and non-fields.

**Verify** `pnpm typecheck && pnpm exec vitest run test/lookup.test.mjs -t 'collection definitions'` must exit 0. Both new getters are read exactly once and both values reach the driver with their first mappings.

### 3. Verify rejected maps and root identity

Add a getter whose very first captured mapping collides with a sibling, and assert `TypeError` even if a later read would have been unique. Add a root getter that first returns a valid mapped ObjectId and would later return an invalid field. Verify a successful insert still uses the first root ID, with one access. Keep the previous post-declaration mutation case.

**Verify** `pnpm exec vitest run test/lookup.test.mjs -t 'collection definitions'` must pass all declaration tests. `pnpm check` exits 0.

## Test plan

Exercise one root map, a nested map, a colliding first snapshot and an unstable root. Compare captured arguments with `toEqual` or compare sorted own keys and individual values so the null-prototype driver document is accepted. Verify the input getter is never invoked by inserts after declaration. Keep the shared installed-application setup and do not send these synthetic inserts to a real collection.

## Done criteria

- [ ] `pnpm exec vitest run test/lookup.test.mjs -t 'collection definitions'` passes including all new cases.
- [ ] `rg -n 'Object\.fromEntries\(Object\.entries\(fields\)\)' src/index.ts` shows one capture site in the helper.
- [ ] `git diff --exit-code -- src/collection/insert.ts src/field-model.ts` exits 0 from a clean baseline.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 005 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if a current fixture relies on repeated getter evaluation, a normal plain field map loses its generic type, or a duplicate first snapshot reaches binding. Do not silently drop accessors or run default factories at declaration time.

## Maintenance notes

This plan preserves existing getter support with first-read semantics. Freeze the copy, leaving caller objects mutable. Future validators should receive the already captured data map. Preserve the root-only ObjectId rule when sharing code with embedded definitions.
