# 009 · Document filters for missing fields and null values

> Run the drift check first. Follow the steps in order, including each verification. Stop and report a blocker under the conditions below. Update only row 009 of `plans/README.md` unless the reviewer owns the index.
>
> `git diff --stat 16ca171..HEAD -- README.md test/consumer/arguments.ts plans/README.md`
>
> Also run `git status --short`. Compare the excerpts below with the live symbols if files changed. Preserve existing work, including the consumer typecheck instructions that follow the array example.

## Status

| Priority | Effort | Fix risk | Category | Depends on | Planned at |
|---|---|---|---|---|---|
| P3 | S | LOW | docs | [001](001-consumer-typecheck.md) | `16ca171` · 2026-12-24 |

## Why this matters

A caller checking an optional field can accidentally include missing keys by comparing it to null. A null array and an array containing a null element require different filters. These distinctions already work and have runtime coverage, but the README explains how to store the values without showing how to select them. An example tied to the consumer suite will make the matching behavior explicit.

## Current state

`GLOSSARY.md:49–55` defines an optional field by key absence and a nullable field by a value of `null` when present. `README.md:423–437` declares this array.

~~~ts
tags: array(string().nullable()).nullable().optional(),
~~~

`src/collection/filter.ts:8–14,31–45` defines separate operator sets. Lines 206–230 handle `$hasValue` and `$isNull`. Lines 234–266 translate `$contains` into an element match.

~~~ts
expressions.push({ $expr: { $eq: [{ $type: `$${stored}` }, "null"] } })
~~~

~~~ts
operators.push(["$elemMatch", { $eq: validated }])
~~~

`README.md:437–445` goes straight from array storage to build instructions. The mention of `$hasValue` at line 270 concerns update guards. The read examples still lack the distinctions tested in `test/lookup.test.mjs:1424–1451,1466–1524`. The five rows have missing tags, `null`, `[]`, `[null]` and `["sale"]` respectively. Only the second row has an explicit null note. The first, third and fourth omit it. The fifth has a string.

`test/consumer/arguments.ts:70–84` already binds `nestedBound` with compatible fields. Lines 90 and 331–334 contain five of the six intended calls. In-memory consumer checks in both module modes accepted the missing `$exists: false` example and rejected a direct `{ tags: null }` comparison.

Use the existing public imports and `nestedBound` in the fixture, matching `test/consumer/arguments.ts:91–98`.

~~~ts
const savedContainsFilter = { tags: { $contains: "sale" } }
void nestedBound.find(savedContainsFilter)
~~~

Write in the README's example-first style. Name application fields in filters. Keep `optional` and `nullable` distinct and show the result of each example in plain language. Use double quotes and no trailing semicolons.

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

**Allowed edits** `README.md`, `test/consumer/arguments.ts` and the assigned status row in `plans/README.md`.

**Keep unchanged** Filter translation, collection methods, test data, runtime assertions, installation instructions and the glossary. Keep the existing declaration examples and unrelated explanations intact. Leave generated artifacts, dependency versions and lockfiles out of the diff.

## Git workflow

Use the assigned worktree. If branching is requested, use `advisor/009-null-and-missing-filters`. Keep a single logical change. If asked to commit, use an imperative subject such as “Document filters for missing fields and null values”, following “Enforce aggregate sort width in types” (`7fde601`). Leave publishing, merging and pushing to the maintainer.

## Steps

### 1. Check the example calls in the consumer fixture

Check the positive calls in `test/consumer/arguments.ts:90,331–334` and add the missing `$exists: false` call beside the tag cases. Use `void nestedBound.find(…)` with one filter at a time. Include `{ note: null }`, `{ note: { $isNull: true } }`, `{ tags: { $exists: false } }`, `{ tags: { $isNull: true } }`, `{ tags: { $contains: null } }` and `{ shipping: { $hasValue: true } }`. Reuse an existing identical call if present. Add a negative check on `{ tags: null }` and retain the existing `{ plainTags: { $contains: null } }` rejection at lines 355–356. Use short `@ts-expect-error` explanations. Keep the original saved and returned filter cases.

**Verify** `pnpm run typecheck:consumer` must exit 0. `pnpm exec vitest run test/lookup.test.mjs -t 'maps nested application paths and distinguishes missing'` must pass the existing runtime case.

### 2. Add a filter guide beside the array example

Insert a section headed “Filter missing and null values” before “Build and test the package”. Define the example using the same imports as the array example plus `mongoshape` and an existing `nativeDb`. Bind `nestedBound` to an example collection with mapped ObjectId, nullable optional string `note`, nullable optional document `shipping` with a string postal code, and `tags` exactly as above. Make the example independent of any previous block-scoped session.

Use a short lookup table showing that `note: null` matches missing and explicit null, `$isNull: true` selects explicit null, `$exists: false` selects absence, `$contains: null` selects an array containing a null element and `$hasValue: true` selects a present non-null embedded document. Explain that `[]` matches none of the three example tag filters and that `$exists: true` includes explicit null. Show all six positive filter literals in a TypeScript block using the exact same `void nestedBound.find(…)` lines as the fixture. Explain that `find` is lazy and show one actual consumption with `toArray()`. Avoid implying that filters change the inferred result shape.

**Verify** `rg -n 'Filter missing and null values|\$exists|\$isNull|\$contains|\$hasValue' README.md` finds the heading and every operator. Compare the examples with the fixture using the command in the test plan.

### 3. Verify all documented outcomes

Check the five tag cases against the assertions at `test/lookup.test.mjs:1483–1507`, the note cases at lines 1509–1515 and the three present, non-null addresses at line 1466. Mention that the element must be nullable for `$contains: null`. Use a short cross-reference from the array section if the guide is separated from it.

**Verify** `pnpm exec vitest run test/lookup.test.mjs -t 'maps nested application paths and distinguishes missing'` must pass. `pnpm check` exits 0. The comparison below must print `6 verified examples`.

## Test plan

For this documentation change, reuse the existing replica-set test as the behavioral reference. The six query lines should be identical to compiled fixture lines. From the root, run this read-only comparison. It must exit 0 and print `6 verified examples`.

~~~sh
node --input-type=module <<'JS'
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
const guide = readFileSync("README.md", "utf8")
  .split("## Filter missing and null values\n")[1].split("\n## ")[0]
const fixture = readFileSync("test/consumer/arguments.ts", "utf8")
const calls = guide.split("\n").filter(line => line.startsWith("void nestedBound.find("))
assert.equal(new Set(calls).size, 6)
for (const line of calls) assert.ok(fixture.split("\n").includes(line), line)
console.log("6 verified examples")
JS
~~~

Compare exactly the six one-line calls. Use a separate `const` assignment for the consumption example. The comparison checks spelling while the consumer and Vitest suites check types and behavior.

## Done criteria

- [ ] The comparison prints `6 verified examples` and `pnpm run typecheck:consumer` passes in both modes.
- [ ] `pnpm exec vitest run test/lookup.test.mjs -t 'maps nested application paths and distinguishes missing'` passes.
- [ ] `git diff --exit-code -- src test/lookup.test.mjs` exits 0 from a clean baseline.
- [ ] `pnpm check && pnpm build && pnpm test` exits 0. Record any unmet environment prerequisite as BLOCKED.
- [ ] `git diff --check` exits 0. Compare `git status --short` with the starting state and the allowed edits. Include any new files in the review.
- [ ] Row 009 reports DONE after verification, or BLOCKED with the exact failing command and reason, unless the reviewer maintains it.

## STOP conditions

Stop if the live behavior or relevant excerpts differ materially, if a fix requires edits outside scope, or if a check still fails after two focused attempts. Preserve the failing diagnostic without credentials or document values.

Stop if a documented expression disagrees with the replica-set results or if the public types reject a runtime-supported positive example. Record the discrepancy and preserve current behavior. Keep the examples free of credentials and real data.

## Maintenance notes

Review this section when changing `ScalarOperators`, `ObjectFilterOperators` or `ArrayFilterOperators`. README files are excluded from the project formatter. Keep the short calls identical to the consumer fixture so the comparison remains useful.
