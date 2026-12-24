# MongoShape implementation plans

The improve audit on 2026-12-24 covered commit `b5109ad` on `main`. The maintainer selected all nine verified findings for planning. No implementation has started.

**Start with [001](001-consumer-typecheck.md) and [005](005-field-map-snapshot.md).** They can proceed independently. The first makes the consumer type assertions easy to run. The second prevents a changing field definition from silently overwriting one of two supplied values.

## Execution order and status

Each plan contains its own context, excerpts, test cases, scope, commands and stop conditions. Read the entire plan and run its drift check first. Keep other rows unchanged when updating status.

| Plan | Title | Priority | Effort | Fix risk | Depends on | Status |
|---|---|---|---|---|---|---|
| 001 | [Check consumer types without a database](001-consumer-typecheck.md) | P1 | S | LOW | — | TODO |
| 002 | [Reject ambiguous ID flags in pipeline projections](002-projection-id-flags.md) | P1 | S | LOW | [001](001-consumer-typecheck.md) | TODO |
| 003 | [Preserve optional and nullable output aliases](003-conditional-aliases.md) | P1 | M | MED | [001](001-consumer-typecheck.md), [002](002-projection-id-flags.md) | TODO |
| 004 | [Keep Decimal128 in conditional sum results](004-conditional-sums.md) | P1 | M | MED | [001](001-consumer-typecheck.md), [003](003-conditional-aliases.md) | TODO |
| 005 | [Validate and retain one field map snapshot](005-field-map-snapshot.md) | P1 | S | LOW | — | TODO |
| 006 | [Enforce the 32-key sort limit on document reads](006-read-sort-limit.md) | P2 | S | LOW | [001](001-consumer-typecheck.md) | TODO |
| 007 | [Compile each installed consumer once per test run](007-compile-once-per-app.md) | P2 | S | LOW | — | TODO |
| 008 | [Resolve declared _id fields by their stored mapping](008-declared-underscore-id.md) | P2 | S | MED | [001](001-consumer-typecheck.md), [002](002-projection-id-flags.md) | TODO |
| 009 | [Document filters for missing fields and null values](009-null-and-missing-filters.md) | P3 | S | LOW | [001](001-consumer-typecheck.md) | TODO |

S means a few hours of implementation and testing. M means about a day. P1 covers the type checks, incorrect result guarantees and possible data loss. P2 covers boundary inconsistencies and repeated release work. P3 covers documentation. Use TODO, IN PROGRESS, DONE, BLOCKED or REJECTED. Add a short reason when blocking or rejecting a plan.

## Dependency notes

~~~text
001 ──┬── 002 ──┬── 003 ── 004
      │         └── 008
      ├── 006
      └── 009
005   independent
007   independent
~~~

- **001 → 002 → 003 → 004** establishes the consumer command, checks ambiguous flags, preserves conditional field choices, then reuses that handling for accumulator results. Plans 002, 003 and 004 each edit `src/collection/aggregate.ts` and `test/consumer/types.ts`. Keep them sequential.
- **005** can run alongside 001–004. **007** has no implementation dependency. It changes the test harness, so compare its before and after counts on the same baseline.
- **006 and 008** share files with the aggregation plans. 006 needs 001 for consumer checks and 008 also relies on 002 for ID flag behavior. Schedule them after 004 in separate changes to avoid overlapping edits. Check for reuse of generic union helpers before relocating any sort utility.
- **009** needs the consumer command in 001. Coordinate edits to `README.md` with 006. Plans 005–008 all touch `test/lookup.test.mjs`. Keep independent changes in distinct worktrees or apply them one at a time.

## Evidence and recommended decisions

All findings have high confidence in the observed behavior. The proposed changes remain untested. File locations refer to the audit commit.

| Plan | Evidence | Recommended decision |
|---|---|---|
| 001 | `tsconfig.json:15`, `test/lookup.test.mjs:53–60` | Check public calls against source locally and retain the separate installed-package checks. |
| 002 | `src/collection/aggregate.ts:221–226,336–340`, `test/consumer/types.ts:737–739` | Reject ambiguous individual ID flags. Keep complete projection alternatives. |
| 003 | `src/collection/aggregate.ts:356–398,995–1009`, `src/field-model.ts:165–190` | Preserve a missing key and a present null as separate possibilities through subsequent stages. |
| 004 | `src/collection/aggregate.ts:399–405,720–745` | Keep number and Decimal128 totals distinguishable through a second group. |
| 005 | `src/index.ts:131–132,176–189`, `src/collection/insert.ts:173–174` | Read each field getter once, then validate and retain that snapshot. |
| 006 | `src/collection/read-options.ts:181–199`, `test/consumer/types.ts:121–124` | Apply [MongoDB’s 32-key sort limit](https://www.mongodb.com/docs/manual/reference/method/cursor.sort/#limits) to both document reads. |
| 007 | `test/release-matrix.mjs:26–52,186–194`, `test/installed-app.mjs:109–116,168–174`, `test/lookup.test.mjs:60,1690,1714–1715` | Compile once per application per process. The 36-row matrix schedules 128 compilations, including 56 repeats. No time savings were measured. |
| 008 | `src/collection/aggregate.ts:267–272,937–946`, `src/field-model.ts:192–200` | Honor explicit mappings for ordinary fields named `_id`. Keep that spelling reserved for new aliases. |
| 009 | `README.md:423–437`, `test/lookup.test.mjs:1327–1354,1384–1418` | Show how filters distinguish a missing key, null, an empty array and an array containing null. |

## Baseline and limits

- `pnpm check` passed on Node 26.15.1 using the installed pnpm 12.10.1 executable. The default launcher failed to switch versions with `ENOEXEC`. Verify `pnpm --version` before running the gates.
- TypeScript 5.9.3 compiled all six consumer fixtures against `src/index.ts` in memory using strict NodeNext and bundler configurations. Additional type probes and controlled driver responses reproduced the mismatches. No library build or source edit was made.
- The seven installed direct development dependency versions match the lockfile. Automatic approval review rejected the registry audit because sending dependency metadata to npm was outside the approved scope. Advisory coverage is incomplete.
- This standard audit sampled high-churn code, the public API, write validation, read and pipeline behavior, tests, release tooling and documentation. It did not run database integration tests, the release matrix, cross-version editor checks or production benchmarks. Third-party internals, generated artifacts as release evidence and vendored skills were outside scope.

## Findings considered and rejected

- **Reject every empty bulk filter.** `README.md:282,309–319` explicitly permits collection-wide updates and deletes. A stricter opt-in API would require a product decision.
- **Validate every source document before aggregating.** `README.md:215,419–421` and `GLOSSARY.md:73–75` define validation on the returned shape. A separate data-quality scan would be a feature.
- **Treat repeated query execution as redundant I/O.** `README.md:126,215` promises a fresh cursor per consumption. Caching rows would change what callers see.
- **Accept nested update guards inside arbitrary disjunctions.** `README.md:270` deliberately requires an unconditional condition. Preserve that constraint.
- **Refactor the entire aggregation module based on size.** Size alone does not justify a rewrite. The individual plans isolate reproducible failures and check the existing editor behavior.
