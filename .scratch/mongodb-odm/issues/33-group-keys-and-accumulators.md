# 33: Regroup totals and count customers

**What to build:** Summarize the qualifying customers with another group, group orders by postal code and trust each returned key, sum and count to have the inferred type.

**Blocked by:** 20 (Reuse addresses and apply insert defaults), 32 (Report qualifying paid customers)

**Status:** resolved

- [x] Group qualifying totals by literal null, sum the totals and count customers with `$count`. Expect a null key, sum 110 and one customer. Empty input yields no groups. Support grouping without accumulators and grouping again on an earlier key. Compare unordered results by contents.
- [x] Preserve scalar key types including literals and BSON. A missing or null leaf or parent shares a null group when allowed. Grouping by postal code yields a required `_id` of string or null. A returned null for a required customer fails at `_id`. Reject array, document, compound and computed keys.
- [x] Number sums allow nullable and optional paths. Missing, null and nonnumeric inputs contribute nothing. A nonempty group with no numeric amounts yields zero. Counts include every incoming row. Paid amounts 65 and the string `"45"` yield total 65 and count two.
- [x] Allow Decimal128 sums only for a required non-nullable leaf under required non-nullable ancestors. Verify a real Decimal128 result and reject a returned numeric zero. Reject other unsupported sums and malformed accumulators before execution.
- [x] Check exact types, references and completions after regrouping. A small integer total succeeds. A BSON integer total of 9007199254740993 decoded as Long fails at `total`. A decoded Long count also fails. Explain the precision limits of a JavaScript number.

## Answer

Aggregation grouping supports scalar field references and `null` keys, including missing or null optional and nullable paths. Regrouping can use earlier keys and accumulators, and `$count` counts each input row while numeric `$sum` skips missing, null and nonnumeric values. Decimal128 sums are allowed only when the field and all its parents are required and non-nullable. Returned BSON `Long` values are rejected for numeric totals and counts, while Decimal128 totals reject plain JavaScript numbers. The README documents these constraints and the JavaScript number precision limit.

Frozen install, `pnpm check`, `pnpm build`, all 154 installed-consumer tests and `git diff --check c345ded..HEAD` passed. Verification used disposable MongoDB Server 8.0.40, Node 24.21.0, pnpm 12.10.1, TypeScript 5.9.3 and Vitest 5.1.2. The consumer requested MongoDB driver `^8.0.0`, but the exact installed version was not logged.
