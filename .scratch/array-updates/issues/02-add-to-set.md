# Add a value once with $addToSet

Status: open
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
