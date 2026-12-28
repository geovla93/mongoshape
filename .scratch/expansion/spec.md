# Type safety across MongoShape

[Delivery map](map.md) · [Prisma review](research/prisma-type-safety.md)

## Goal

An application can declare a collection once, extract reusable query arguments and refactor an inline query into a function without losing type checks or changing the MongoDB command. The same rules apply to the existing package and every expansion feature. Use the [glossary](../../GLOSSARY.md) and [repository tracker](../../docs/agents/issue-tracker.md).

These are implementation requirements. The original plans preserve the investigation history. Their experiment branches, fixture-only restrictions, alternative APIs and spike reports are superseded for this backlog. Ship working public behavior with documentation and tests. Publication remains a separate decision.

## Package contract

| Surface | Required behavior |
| --- | --- |
| Field constructors, `object`, `array`, `collection`, `mongoshape` | Infer literal choices, optionality, nullability, insert defaults and stored names from one definition. One unmodified root ObjectId maps to stored `_id`. Resolve the actual application key even if a different field is named `_id`. Reject duplicate stored names. Each binding exposes its own schema keys. |
| `InferCollectionInput`, `InferCollectionSelect`, `InferQueryRow` | Distinguish the caller’s insert input, a full read and the current query row. Generated IDs and defaults affect insert requirements. A filter alone never narrows the returned document. |
| `find`, `findOne` | Infer inclusion, exclusion and nested projections, including the ID exception. Sorting never adds output fields. Only find has skip and limit. Keep the existing lazy query versus a promise of one validated row or null. |
| `countDocuments`, `distinct` | Reuse the same filter rules. Infer a number or an array of the selected scalar kind respectively. Missing values contribute no distinct result. Permit null only on a nullable leaf. No inherited paging or projection. |
| `insertOne`, `insertMany` | Check exact insert inputs recursively. Validate the entire ordered batch before writing. Retain the application’s driver BSON types and return one ObjectId or an ordered list of them. |
| `updateOne`, `updateMany`, `deleteOne`, `deleteMany` | Check filters, operators, paths and options in their actual context, including required parent guards. Single writes need a condition. Multi-writes can explicitly target all documents. Keep acknowledged matched and modified counts or a deletion count. |
| `aggregate` and every stage | Infer the next row from the current one and keep complete alternatives correlated. Only offer fields, operands and methods legal in the current scope. Track the schema separately from the row for joins. Validate the final shape, including nested array paths. |

## Rules for every feature

1. **Make the call site the test.** Check public imports in strict ESM. Cover inline objects, saved literals, function results and a finite union containing one invalid choice. Reject extra visible keys at every supported depth. Preserve complete valid alternatives and independent choices without generating every possible combination. Avoid widening to `any`, broad string paths or caller-provided result types. Keep an independently written expected type.
2. **Make editor help specific.** Probe valid and forbidden suggestions at the operation, field and operator being edited. Point diagnostics at the offending argument or path. Do not expose private type markers. For literals known to be invalid, test the diagnostic with a reasoned `@ts-expect-error`. For information erased by TypeScript, test the runtime check.
3. **Check the same contract at runtime.** Exercise JS calls that bypass types. Follow existing synchronous construction and promise rejection behavior. Reject invalid arguments before driver work. Inspect own data, including hidden extra keys, reject symbols and accessors on operation input, and keep arrays dense. Preserve caller input. Capture lazy inputs once, including mutable BSON values. An explicitly undefined field condition must never disappear into a broader query.
4. **Map names once.** Use application paths at the API. Resolve stored names against the correct current shape. New aliases are literal, nonempty, free of dots and NUL, cannot start with `$`, and reserve `_id` where the stage supplies or excludes it. Preserve inner mappings on copies. Build own fields safely even for names such as `__proto__`. Preserve the order of sort keys.
5. **Keep execution predictable.** No I/O while building a query. Preserve immutable branches, a fresh cursor per consumption, exact caller session, array and async-iterator row parity, cleanup on early exit or error and precedence of the original failure. A malformed returned field raises `MongoShapeValidationError` with operation, phase, application path, differing stored path, reason and row index where applicable. Paths include array indexes. Omit raw values. Preserve driver error identity, including partial results. A valid final row cannot establish the validity of discarded data.

## Verification

- Start from the current checkout and compare the affected public contracts with the [review baseline](map.md#notes). Reuse [consumer fixtures](../../test/consumer), [editor checks](../../test/editor/editor.ts), [driver doubles](../../test/input-snapshots.test.mjs) and [installed application tests](../../test/lookup.test.mjs). Add a failing control for each new behavior, then implement the smallest complete change. Keep tests for existing guarantees.
- Run `pnpm check` with the pinned package manager, then `pnpm build`. Verify public declarations in installed applications. Source aliases alone cannot demonstrate that an export ships. Run `pnpm test` with an isolated replica set for runtime changes and integrated package verification. Keep the URI out of reports. Use disposable fixtures, clean up only resources created for the run, compare stored commands and results with independently authored driver calls.
- Each task includes the relevant type, editor, input, mapping and result evidence plus a public usage example for new behavior. For type-only work, check the installed import and absence of runtime changes. For runtime work, a driver double alone cannot establish server behavior. Record versions, commands, results, limitations and any missing evidence in the issue. Leave it open if required evidence is missing.
- Run the [release matrix](../../README.md#release-matrix) on a single tarball as the final integrated check. Preserve supported compilers, module modes, driver lines, servers and Node versions. Record compiler instantiations and check time on comparable fixtures for the new join and facet types. Avoid timing claims based on one run.

## Boundaries

Keep the existing package entry point, collection definitions, public object syntax, driver ownership and validation model. No code generation, extra public shape language, general expression builder, new filter or update type exports, raw-stage assertion API, prepared statements, standalone count stage, broad ObjectId ordering or cursor pagination. Existing offset paging stays covered.

## Implementation issues

- [01 · Check reusable definitions, filters and read results](issues/01-definitions-and-reads.md)
- [02 · Check reusable inserts, updates and deletes](issues/02-writes.md)
- [03 · Check stage availability and result inference across existing pipelines](issues/03-pipeline.md)
- [04 · Verify group and array behavior across the five extensions](issues/04-combined-contracts.md)
- [05 · Verify the integrated package from public imports](issues/05-installed-package.md)
