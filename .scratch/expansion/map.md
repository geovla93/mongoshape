# MongoShape expansion

Start with [010 · Export InferQueryRow](../infer-query-row/issues/01-export-query-row.md). Read the [package-wide specification](spec.md) with each feature. These are implementation tickets. No feature has been implemented or verified by this planning review.

## Notes

Reviewed the [nine plans](../../plans/README.md) against `8df749f` on 2026-12-28. The index describes isolated experiments. The table below tracks the agreed delivery scope. Each row links to one specification and its local tasks. Numbers restart at 01 in each directory. In `Blocked by`, a bare number belongs to that directory and `slug/NN` refers to another feature. A blank list means no prerequisite.

| Plan | Priority | Specification | Issues in local order |
| --- | --- | --- | --- |
| 010 | P1 | [Name a saved query’s row](../infer-query-row/spec.md) | [01 Export InferQueryRow for finds and pipelines](../infer-query-row/issues/01-export-query-row.md) |
| 012 | P1 | [Filter arrays by length, membership and element](../array-filters/spec.md) | [01 Match an exact length and all requested values](../array-filters/issues/01-length-and-membership.md) · [02 Require one address to satisfy every condition](../array-filters/issues/02-element-conditions.md) |
| 013 | P1 | [Report extrema and averages](../group-accumulators/spec.md) | [01 Report minimum and maximum values](../group-accumulators/issues/01-extrema.md) · [02 Average numeric values without changing counts](../group-accumulators/issues/02-average.md) |
| 014 | P1 | [Unwind one array into occurrences](../unwind/spec.md) | [01 Replace a top-level array with its elements](../unwind/issues/01-unwind-elements.md) · [02 Keep parents with missing, null or empty arrays](../unwind/issues/02-preserve-parents.md) |
| 015 | P2 | [Group by named scalar components](../compound-group-keys/spec.md) | [01 Group by one or more named scalar values](../compound-group-keys/issues/01-named-keys.md) · [02 Project, filter, sort and regroup by key components](../compound-group-keys/issues/02-use-key-components.md) |
| 016 | P2 | [Append scalar elements with guarded updates](../array-updates/spec.md) | [01 Append one scalar with $push](../array-updates/issues/01-push.md) · [02 Add a value once with $addToSet](../array-updates/issues/02-add-to-set.md) |
| 017 | P3 | [Join collections by equality](../typed-lookup/spec.md) | [01 Resolve an equality join on the originating binding](../typed-lookup/issues/01-join-collections.md) · [02 Join reshaped rows and validate returned matches](../typed-lookup/issues/02-reshaped-joins.md) |
| 018 | P3 | [Build a report with independent facets](../typed-facet/spec.md) | [01 Separate stage construction from query consumption](../typed-facet/issues/01-branch-construction.md) · [02 Execute named branches in one aggregate command](../typed-facet/issues/02-facet-reports.md) |
| Follow-up | P3 | [Join and unwind inside a facet](../facet-joins/spec.md) | [01 Enrich the leaderboard without multiplying revenue](../facet-joins/issues/01-preserve-summary.md) |
| Package | Shared | [Type safety across MongoShape](spec.md) | [01 Check reusable definitions, filters and read results](issues/01-definitions-and-reads.md) · [02 Check reusable inserts, updates and deletes](issues/02-writes.md) · [03 Check stage availability and result inference across existing pipelines](issues/03-pipeline.md) · [04 Verify group and array behavior across the five extensions](issues/04-combined-contracts.md) · [05 Verify the integrated package from public imports](issues/05-installed-package.md) |

### Order of work

1. Start with 010. The three package-wide tasks for existing APIs can proceed alongside the feature work. Each extension must meet the same [verification requirements](spec.md#verification).
2. Prioritize 012, 013 and 014, then 015 and 016. These five have no technical dependency on 010 or on each other. Review changes to group together and compare missing arrays, null containers and nullable elements in [the combined tests](issues/04-combined-contracts.md).
3. After the five extensions and their combined review, 017 and 018 can proceed independently. Neither requires the other. The [composition issue](../facet-joins/issues/01-preserve-summary.md) requires both plus unwind.
4. Finish with [installed package verification](issues/05-installed-package.md). Record the evidence before claiming success. No release or publication is scheduled here.

Follow the [local tracker](../../docs/agents/issue-tracker.md). Choose the lowest-numbered open, unblocked ticket in the selected feature. Mark it claimed before work. Record the answer and evidence when resolved, append discussion under Comments and link the result below.

## Decisions so far

- Write implementation issues directly. The original experiments remain historical inputs. Their candidate comparisons, branch instructions and TODO states are separate from implementation progress.
- Apply the [Prisma findings](research/prisma-type-safety.md) to existing and new APIs. Reuse the current row, field scope, exact input and allowed-method patterns across the package. Keep application names, plain objects, native BSON, direct definitions and final-row validation.
- [010](../infer-query-row/spec.md) uses structural query inference with a diagnostic for invalid arguments. [012](../array-filters/spec.md) requires actual arrays even for a single requested value. [016](../array-updates/spec.md) keeps append operations on required non-null scalar arrays.
- [013](../group-accumulators/spec.md) derives nullable values from the entire operand path. [015](../compound-group-keys/spec.md#correction-to-plan-015) accepts one or more named required scalar paths. Both existing postal-code rejection cases remain valid. [014](../unwind/spec.md) includes preservation and tracks missing keys separately from null values.
- [012 issue 01](../array-filters/issues/01-length-and-membership.md) and [issue 02](../array-filters/issues/02-element-conditions.md) are implemented and resolved. `$size` and `$all` use mapped array guards and exact validation. Element conditions use recursive checking and stored path mapping. Both results include the integrated verification evidence in the [release ledger](../array-filters/release-results.json).
- [010 issue 01](../infer-query-row/issues/01-export-query-row.md) is implemented and resolved. `InferQueryRow` extracts the row from a public query type; installed consumer, editor and type checks passed.
- [013 issue 01](../group-accumulators/issues/01-extrema.md) implements `$min` and `$max` for number, Decimal128 and Date references, with inferred nullability and runtime result validation.
- [013 issue 02](../group-accumulators/issues/02-average.md) implements `$avg` for number and Decimal128 references, including inferred nullability and retained-result validation. Pinned checks and the full replica-set suite passed.
- [015 issue 01](../compound-group-keys/issues/01-named-keys.md) implements named keys from required scalar paths, with mapped stored paths and exact row inference; consumer checks, build and all 217 tests passed.
- [015 issue 02](../compound-group-keys/issues/02-use-key-components.md) verifies component filtering, sorting, projection and regrouping, including editor suggestions and malformed retained component paths; public consumer checks and the full 217-test suite passed.
- [014 issue 01](../unwind/issues/01-unwind-elements.md) adds a typed `$unwind` stage for top-level arrays, with branch-specific paths and legal next-stage methods.
- [014 issue 02](../unwind/issues/02-preserve-parents.md) adds `preserveNullAndEmptyArrays` with exact and dynamic-boolean inference, and passed the integrated check, build and full 216-test suite.
- [Package issue 01](issues/01-definitions-and-reads.md) is resolved. Shared definitions and existing read APIs passed the expanded consumer, editor and runtime coverage; no source fix was needed.
- [Package issue 03](issues/03-pipeline.md) is resolved. Expanded inline/saved/factory consumer, editor and runtime checks confirm stage availability, row inference and command/result parity; consumer compiler diagnostics are recorded for later comparison.
- [Package issue 04](issues/04-combined-contracts.md) is resolved. Combined mapped-array filtering and both unwind modes, required-array append behavior, named-key accumulators and guarded nested updates passed integrated consumer, editor and replica-set checks; no shared source change was needed.
- [Array updates issue 01](../array-updates/issues/01-push.md) is resolved. `$push` is implemented with typed operands, mapped paths and parent guards; the integrated check, build, installed consumer/editor verification and full suite passed.
- [Array updates issue 02](../array-updates/issues/02-add-to-set.md) is resolved. `$addToSet` shares the contextual update shape and exact checks, with mapped paths, parent guards, operator conflict checks and installed editor completions; integrated checks, build and the 218-test suite passed.
- [Package issue 02](issues/02-writes.md) is resolved. The six write methods retain exact validation and guarded paths while installed editor completion covers insert literals, update operators and paths, and delete filters; checks, build and the 218-test suite passed.
- [ADR 0001](../../docs/adr/0001-scope-joins-to-the-database-binding.md) scopes joins, including self-joins, to the database binding. [ADR 0002](../../docs/adr/0002-build-facet-branches-without-execution.md) keeps facet callbacks from executing queries. Add lookup and unwind inside facets only with the [independent revenue test](../facet-joins/spec.md).
- [018 issue 01](../typed-facet/issues/01-branch-construction.md) separates private stage construction from query consumption. Internal checks cover stage-only restrictions across chains and reject empty, parent, foreign, promise, lookalike and other-callback results by callback origin; replica-set tests preserve snapshots, fresh cursors, session identity and no-I/O construction.
- [017 issue 01](../typed-lookup/issues/01-join-collections.md) implements binding-scoped equality lookup with mapped full foreign rows and native aggregate parity. Small and wide binding diagnostics (12 and 80 unrelated numeric fields) record control versus two-branch instantiations and check times; full verification passed.
- [017 issue 02](../typed-lookup/issues/02-reshaped-joins.md) verifies projected and grouped local keys, exact inference and editor scope, mapped malformed nested lookup rows, array filtering and unwind behavior. Native aggregate comparison and the full 224-test package suite passed.
- [018 issue 02](../typed-facet/issues/02-facet-reports.md) adds typed facet branches with one aggregate command and recursive result validation; public, editor and replica-set checks passed.
- [Facet joins issue 01](../facet-joins/issues/01-preserve-summary.md) enables lookup and unwind inside facet branches; check, build, installed editor probes and all 225 tests passed, including native-pipeline parity for independent detail and summary branches.
- [Package issue 05](issues/05-installed-package.md) verifies the integrated package from public ESM imports in both installed applications. All operation families, `InferQueryRow`, and the composed report passed independent type/native checks; the frozen release matrix passed all 36 rows with no missing evidence.
- **Deferred by the maintainer** — [011 · Cursor pagination](../../plans/011-cursor-pagination.md). No implementation issues or approved `findPage` API. Preserve current offset paging. Revisit boundary visibility, ordering and stable traversal if this feature returns.

## Fog

No product choices are pending. Implementation still needs to demonstrate the selected size bounds on supported servers, exact inference and editor cost on wide schemas and branch sets, malformed legacy data behavior, and installed-package compatibility. Each belongs to an acceptance test above. Reopen a decision if evidence contradicts its contract.
