# 32: Report qualifying paid customers

**What to build:** Save a pipeline of paid orders grouped by customer and continue it with a minimum total of 100. The editor offers the fields at each stage and the application receives validated groups without supplying a report type.

**Blocked by:** 22 (Stream and rerun order searches), 23 (Reuse scalar filters)

**Status:** ready-for-agent

- [ ] `aggregate` accepts an optional session. An empty pipeline behaves like a full read. Each chained stage returns a new lazy pipeline. Capture arguments and validate them synchronously with no driver call. Reject unsupported stages, options and invalid references. Mutating the arguments later leaves the pipeline unchanged.
- [ ] Seed paid amounts 65 and 45 for c1, paid 65 for c2 and open 45 for c2. Use `match` on paid status, `group` by `$customerId` with a numeric `$sum` of `$amount`, then `match` totals of at least 100. Inspect the stored reference `$customer_id`. The source has totals 110 and 65. Only c1 qualifies with 110.
- [ ] After grouping, offer only `_id` and `total`. Diagnose discarded fields including `status` at their use. A saved minimum-total condition fails before grouping and works afterwards. Literal group references survive extraction into ordinary functions. Reject widened references at the consuming call.
- [ ] Assert a string `_id` and numeric `total` separately for array elements and async rows. Fail unchecked access to the first array element and detect a substituted `any` total. Matching preserves the current shape and uses the same filter rules as reads.
- [ ] Validate only the final rows. With paid amounts 65 and the stored string `"45"`, a valid total of 65 yields no qualifying row or validation error. An invalid final row fails before exposure. Confirm fresh cursors, the supplied session and cleanup on exhaustion, early exit and failures.
