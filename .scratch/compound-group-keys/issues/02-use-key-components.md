# Project, filter, sort and regroup by key components

Status: resolved
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Group by one or more named scalar values](01-named-keys.md).

Carry the embedded group key through all remaining stages. Keep [projection rules](../../../src/collection/projection.ts) consistent with existing ID inclusion and exclusion.

## Acceptance

- [x] The projected paid branch returns c1/110 and c2/65 with exactly those fields. Regroup by `"$_id.state"` for paid 175 and open 10. A whole-key alias supports paths under its new name.
- [x] Check completions for the child names, correct literal filtering and preservation of branch alternatives. Reject `_id.customer_id`, old source fields, invalid states, whole-document sorting and missing component names.
- [x] Insert a malformed order missing its required customer via the driver. Inspect the native key. A retained missing component fails at its nested result path. Dropping the key allows valid totals. Verify branch reuse, session, both consumers and the independent source query.

## Answer

Verified that the embedded `_id` components remain usable by later `match`, `sort`, `project` and `group` stages. Projection of the paid branch returns exactly `customerId` and `total`; regrouping by state returns paid 175 and open 10. The existing aggregate stage types and mapping already handled these paths, so the implementation change adds public consumer, editor and server coverage plus a README example.

## Comments

- 2026-12-28: Claimed on `expansion/components`, based on `integration/expansion` at `11e9030`. TDD seams: the public `aggregate()` stage construction boundary for TypeScript/runtime argument acceptance, the public `toArray()` result boundary for server behavior and validated row paths, and editor language-service completions at the public stage call sites. These cover type legality, execution, diagnostics and suggestions.
- 2026-12-28: Resolved. Added exact `InferQueryRow` consumer assertions, invalid path/state/sort controls, runtime execution and validation checks for projected and regrouped named keys, branch reuse, session forwarding, array and async-iterator consumers, malformed missing components, and a separately authored native aggregation. The installed editor probe checks projected alias and literal component value suggestions. README now shows component use in later stages.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verifyDepsBeforeRun=false check` — passed after adding consumer assertions (lint, format, package typecheck, and both consumer module-resolution checks).
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verifyDepsBeforeRun=false check` — passed lint, format, package typecheck, and both consumer module-resolution checks after the final consumer assertions.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm --config.verifyDepsBeforeRun=false test` — passed all 217 tests across 2 files on the isolated replica set. This includes the installed editor probe, exact consumer row types, independent native aggregation results, branch reuse, session forwarding, both result consumers and nested missing-component validation.
- Merged `integration/expansion` at `80786ef` before final verification.
- 2026-12-28: The installed editor probe now completes at the `sort` key for an invalid `_id.customer_id`, requires the valid `"_id.customer"` and `"_id.state"` suggestions, and excludes the stored name and source fields. `source /private/tmp/mongoshape-expansion-env.sh && pnpm check && pnpm build && pnpm test` passed; the suite reports 217 tests across 2 files, including the installed TypeScript 5.9.3 editor probe.
- 2026-12-28: Follow-up after `baf12d4`: named group component aliases now use the same static alias rule as accumulator names. Consumer controls reject dotted, empty, dollar-prefixed, NUL-containing, symbol and broad string keys; a computed `__proto__` component remains accepted. The consumer typecheck passed.
- 2026-12-28: Follow-up after `baf12d4`: applied the shared group alias validator to each named `_id` component. Consumer probes reject dotted, empty, dollar-prefixed, NUL-containing, symbol and broad string component keys while retaining `__proto__`; final `pnpm check`, `pnpm build` and `pnpm test` passed (226 tests).
