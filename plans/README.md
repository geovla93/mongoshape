# MongoShape implementation plans

**Next up is [006 — Enforce the 32-key sort limit on document reads](006-read-sort-limit.md).** Both `find` and `findOne` still pass 33 keys to the driver. Plans 006–009 all have their dependencies satisfied.

Reconciled on 2026-12-24 at `16ca171` on `fix_review_findings`. This branch contains all five P1 implementations. Plans 001–005 passed the spot checks below. Plans 006–009 still apply and were refreshed against this commit. No plans were blocked, in progress or retired.

## Execution order and status

Each plan contains its own context, excerpts, test cases, scope, commands and stop conditions. Read the entire plan and run its drift check first. Keep other rows unchanged when updating status.

| Plan | Title | Priority | Effort | Fix risk | Depends on | Status |
|---|---|---|---|---|---|---|
| 001 | [Check consumer types without a database](001-consumer-typecheck.md) | P1 | S | LOW | — | DONE · verified (`0381138` on `advisor/001-consumer-typecheck`) |
| 002 | [Reject ambiguous ID flags in pipeline projections](002-projection-id-flags.md) | P1 | S | LOW | [001](001-consumer-typecheck.md) | DONE · verified (`150a2de` on `advisor/002-projection-id-flags`) |
| 003 | [Preserve optional and nullable output aliases](003-conditional-aliases.md) | P1 | M | MED | [001](001-consumer-typecheck.md), [002](002-projection-id-flags.md) | DONE · verified (`97f6803` on `advisor/003-conditional-aliases`) |
| 004 | [Keep Decimal128 in conditional sum results](004-conditional-sums.md) | P1 | M | MED | [001](001-consumer-typecheck.md), [003](003-conditional-aliases.md) | DONE · verified (`2d947d4` on `advisor/004-conditional-sums`) |
| 005 | [Validate and retain one field map snapshot](005-field-map-snapshot.md) | P1 | S | LOW | — | DONE · verified (`f1b37ec` on `advisor/005-field-map-snapshot`) |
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

- **006, 007 and 008** all edit `test/lookup.test.mjs`. Run them in order for a single checkout. Compare the compilation counts for 007 before and after its change on the same baseline.
- **006 and 008** also share `src/collection/aggregate.ts` and `test/consumer/types.ts`. Preserve the union helpers used by conditional aliases and sums in 006, and the single-flag checks from 002 in 008.
- **009** shares `README.md` with 006 and can run alongside 007 or 008. Recheck drift after each change lands.

## Verification at `16ca171`

`pnpm check` passed on Node 26.15.1 with the installed pnpm 12.10.1 executable and TypeScript 5.9.3. The default launcher could not reliably switch versions. Confirm `pnpm --version` before running checks. The consumer compiler also passed with `--extendedDiagnostics`. Runtime spot checks used the current source in memory with driver doubles. This reconciliation skipped the package build, installed-app tests, live MongoDB and release matrix.

| Plan | Evidence | Verified behavior |
|---|---|---|
| 001 | `package.json:23,29`, `tsconfig.consumer.json:1–9` | NodeNext and bundler both included all six fixtures and `src/index.ts`, excluding the package’s built declarations. A command-line missing-types control produced TS2688. |
| 002 | `src/collection/aggregate.ts:221–222,247–260`, `test/consumer/types.ts:1757–1797` | Ambiguous flags fail type checking. Complete alternatives compile, and literal flags produce the expected driver projections. |
| 003 | `src/collection/aggregate.ts:399–426,478–481`, `test/consumer/types.ts:1881–1973` | Later projections preserve a missing key and a present null. The fixture also checks independent aliases and incompatible filters. |
| 004 | `src/collection/aggregate.ts:427–436,454–465`, `test/consumer/types.ts:1994–2097` | Conditional totals retain both number and Decimal128 through regrouping. Counts remain numeric. |
| 005 | `src/index.ts:79–83,136,182–194`, `test/lookup.test.mjs:337–432` | Root and embedded getters ran once. Both stored values survived the insert and a collision on the first read raised `TypeError`. |

## Remaining findings at `16ca171`

| Plan | Evidence | What remains |
|---|---|---|
| 006 | `src/collection/read-options.ts:41–57,181–199`, `test/consumer/types.ts:121–124` | Both compiler modes and both read methods accept a literal 33-key sort. Apply [MongoDB’s 32-key limit](https://www.mongodb.com/docs/manual/reference/method/cursor.sort/#limits) consistently with aggregation. |
| 007 | `test/release-matrix.mjs:26–52,186–194`, `test/installed-app.mjs:109–116,168–174`, `test/lookup.test.mjs:60,1787,1811–1812` | The 36 rows schedule 128 full compilations (16 × 3 + 20 × 4). Compiling once per installation would remove 56 repeats. Time savings are unmeasured. |
| 008 | `src/collection/aggregate.ts:275–280,909–922,963–982`, `src/field-model.ts:192–200` | A declared `_id` mapped to `legacy` works in direct reads and fails in pipeline selections. The compiler also accepts mixed modes. Keep `_id` reserved for new aliases. |
| 009 | `README.md:423–445`, `test/lookup.test.mjs:1424–1451,1466–1515`, `test/consumer/arguments.ts:90,331–334` | Document the six filter examples. Five already have literal consumer calls. Both compiler modes accept the missing `$exists: false` call. |

## Original audit and limits

The maintainer selected all nine findings from the 2026-12-24 audit of `b5109ad` on `main`. The following limits apply to that audit.

- The seven installed direct development dependency versions match the lockfile. Automatic approval review rejected the registry audit because sending dependency metadata to npm was outside the approved scope. Advisory coverage is incomplete.
- This standard audit sampled high-churn code, the public API, write validation, read and pipeline behavior, tests, release tooling and documentation. It did not run database integration tests, the release matrix, cross-version editor checks or production benchmarks. Third-party internals, generated artifacts as release evidence and vendored skills were outside scope.

## Findings considered and rejected

- **Reject every empty bulk filter.** `README.md:282,309–319` explicitly permits collection-wide updates and deletes. A stricter opt-in API would require a product decision.
- **Validate every source document before aggregating.** `README.md:215,419–421` and `GLOSSARY.md:73–75` define validation on the returned shape. A separate data-quality scan would be a feature.
- **Treat repeated query execution as redundant I/O.** `README.md:126,215` promises a fresh cursor per consumption. Caching rows would change what callers see.
- **Accept nested update guards inside arbitrary disjunctions.** `README.md:270` deliberately requires an unconditional condition. Preserve that constraint.
- **Refactor the entire aggregation module based on size.** Size alone does not justify a rewrite. The individual plans isolate reproducible failures and check the existing editor behavior.
