# 23: Reuse scalar filters

**What to build:** Find matching orders using plain filters written inline, saved or returned from ordinary functions. Extracting a condition preserves checks on its fields and values.

**Blocked by:** 19 (Insert and read scalar values)

**Status:** resolved

- [x] Exercise scalar filters through a bound collection read. Inspect mapped commands and compare matches with direct driver results. Use the same filter rules wherever a filter is accepted. Matching paid orders leaves the full declared status union on returned documents.
- [x] Support direct equality, `$eq`, `$ne`, `$in`, `$nin` and `$exists`. Check every membership list value against the non-null field type. For number, Decimal128, date, string and literal string choices, also support `$lt`, `$lte`, `$gt` and `$gte` with the field’s own type.
- [x] Sibling conditions combine with AND. Verify nested nonempty `$and` and `$or` arrays, including a rejected empty array and a bad field in just one alternative. An empty top-level read filter selects all documents.
- [x] Accept a saved customer equality and a paid status preserved as a literal. Diagnose `statuz` beside a valid key, a widened status, arbitrary unnarrowed names, invalid operators, incorrect list elements and unsupported regular expressions. Pair each diagnostic with a valid call and check field completions.
- [x] Submit hidden invalid keys and unsupported conditions from JavaScript. Observe zero driver calls and an input error at the first offending path. Reject undeclared stored spellings and verify the alternative mapping where `customer_id` is itself an application name.

## Answer

Scalar filters can be written inline, saved or returned from ordinary functions while preserving field and value checks. Equality, membership, existence and same-type range operators work with sibling AND conditions and nested `$and`/`$or`. Invalid filters are rejected before driver calls, and mapped names are used consistently. Paid-order results retain the declared status union. At `beaeeea`, all five acceptance items passed. Frozen install, build (including typecheck), 72/72 tests with the installed consumer/editor against an isolated MongoDB replica set, and `git diff --check main..HEAD` passed. The verified versions were Node 24.21.0, pnpm 12.10.1, TypeScript 5.9.3, MongoDB driver 8.0.0, MongoDB Server 8.0.40 and Vitest 5.1.2.
