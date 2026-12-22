# 23: Reuse scalar filters

**What to build:** Find matching orders using plain filters written inline, saved or returned from ordinary functions. Extracting a condition preserves checks on its fields and values.

**Blocked by:** 19 (Insert and read scalar values)

**Status:** ready-for-agent

- [ ] Exercise scalar filters through a bound collection read. Inspect mapped commands and compare matches with direct driver results. Use the same filter rules wherever a filter is accepted. Matching paid orders leaves the full declared status union on returned documents.
- [ ] Support direct equality, `$eq`, `$ne`, `$in`, `$nin` and `$exists`. Check every membership list value against the non-null field type. For number, Decimal128, date, string and literal string choices, also support `$lt`, `$lte`, `$gt` and `$gte` with the field’s own type.
- [ ] Sibling conditions combine with AND. Verify nested nonempty `$and` and `$or` arrays, including a rejected empty array and a bad field in just one alternative. An empty top-level read filter selects all documents.
- [ ] Accept a saved customer equality and a paid status preserved as a literal. Diagnose `statuz` beside a valid key, a widened status, arbitrary unnarrowed names, invalid operators, incorrect list elements and unsupported regular expressions. Pair each diagnostic with a valid call and check field completions.
- [ ] Submit hidden invalid keys and unsupported conditions from JavaScript. Observe zero driver calls and an input error at the first offending path. Reject undeclared stored spellings and verify the alternative mapping where `customer_id` is itself an application name.
