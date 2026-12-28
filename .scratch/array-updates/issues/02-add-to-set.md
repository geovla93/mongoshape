# Add a value once with $addToSet

Status: claimed
Type: task
Blocked by: 01

[Specification](../spec.md) · [Shared acceptance](../../expansion/spec.md#verification)

Requires [01 · Append one scalar with $push](01-push.md).

Apply the shared target and guard rules to the second operator and verify interactions across all five update operators.

## Acceptance

- [ ] Adding "paid" to ["paid","paid"] gives matched 1, modified 0 with duplicates intact. Add "expedite" twice and find exactly one new occurrence. Check equivalent updateMany counts, a disjoint simultaneous change and an untouched control against a native collection.
- [ ] Reject `$push` and `$addToSet` on the same path. Test each new operator against each older one and parent or child conflicts in saved alternatives. Accept the same path in mutually exclusive valid alternatives. Confirm the same parent guards and mapped output on both methods.
- [ ] Test a nullable element, Date and ObjectId values, malformed storage and session propagation. Preserve an injected partial multi-write error by identity. Verify MongoShape invokes the driver once even on failure. Document the difference between duplicate behavior and retry safety.

## Comments

- Implemented `$addToSet` using the existing scalar-array target and value rules, path resolver, mapped update path, and dotted-parent guards. Added pairwise path conflicts with all existing operators and kept mutually exclusive alternatives valid. The runtime forwards one mapped `$addToSet` operator directly to the driver.
- Added consumer type cases, editor probes for operator/path/value completion, native and MongoShape integration comparisons, nullable/Date/ObjectId elements, malformed storage, session forwarding, error identity and single-driver-call coverage. README explains duplicate preservation, unordered output, and why duplicate suppression does not make partial multi-write failures safe to retry.
- `source /private/tmp/mongoshape-expansion-env.sh && pnpm check` passed. `source /private/tmp/mongoshape-expansion-env.sh && pnpm exec vitest run test/lookup.test.mjs -t 'adds one scalar per array value'` passed against the isolated MongoDB 8.0 replica set, including the native update comparison, malformed storage and injected error checks.
- `pnpm test` passed 216 tests and failed the installed editor probe because TypeScript did not offer `$addToSet` at the operator cursor. The `$addToSet` runtime, type and path/value editor probe coverage is present; the operator completion depends on the shared contextual update fix being integrated. Keep this ticket claimed until that full editor check passes.
