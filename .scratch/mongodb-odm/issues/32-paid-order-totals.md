# 32: Report qualifying paid customers

**What to build:** Save a pipeline of paid orders grouped by customer and continue it with a minimum total of 100. The editor offers the fields at each stage and the application receives validated groups without supplying a report type.

**Blocked by:** 22 (Stream and rerun order searches), 23 (Reuse scalar filters)

**Status:** resolved

- [x] `aggregate` accepts an optional session. An empty pipeline behaves like a full read. Each chained stage returns a new lazy pipeline. Capture arguments and validate them synchronously with no driver call. Reject unsupported stages, options and invalid references. Mutating the arguments later leaves the pipeline unchanged.
- [x] Seed paid amounts 65 and 45 for c1, paid 65 for c2 and open 45 for c2. Use `match` on paid status, `group` by `$customerId` with a numeric `$sum` of `$amount`, then `match` totals of at least 100. Inspect the stored reference `$customer_id`. The source has totals 110 and 65. Only c1 qualifies with 110.
- [x] After grouping, offer only `_id` and `total`. Diagnose discarded fields including `status` at their use. A saved minimum-total condition fails before grouping and works afterwards. Literal group references survive extraction into ordinary functions. Reject widened references at the consuming call.
- [x] Assert a string `_id` and numeric `total` separately for array elements and async rows. Fail unchecked access to the first array element and detect a substituted `any` total. Matching preserves the current shape and uses the same filter rules as reads.
- [x] Validate only the final rows. With paid amounts 65 and the stored string `"45"`, a valid total of 65 yields no qualifying row or validation error. An invalid final row fails before exposure. Confirm fresh cursors, the supplied session and cleanup on exhaustion, early exit and failures.

## Answer

Aggregation pipelines accept sessions, capture and validate stages before driver calls, and preserve their arguments. Paid orders grouped by customer produced totals of 110 and 65, with only c1 qualifying at 110. Stage types reject discarded fields and widened references, and final rows are validated for array and async iteration. A stored string amount is ignored by MongoDB's numeric sum, while malformed final rows fail before exposure. Cursor lifecycle and session forwarding passed replica-set checks.

Frozen install, `pnpm check`, `pnpm build`, all 151 installed-consumer tests and `git diff --check main..HEAD` passed. Verification used Node 24.21.0, pnpm 12.10.1, TypeScript 5.9.3, Vitest 5.1.2 and MongoDB driver 8.0.0 against MongoDB Server 8.0.40.
