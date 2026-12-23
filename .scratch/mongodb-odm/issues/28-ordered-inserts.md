# 28: Import ordered batches

**What to build:** Import a nonempty ordered batch with `insertMany`. Let importers distinguish a batch rejected before submission from a driver failure that leaves some orders in storage.

**Blocked by:** 21 (Store arrays of values and documents)

**Status:** resolved

- [x] Accept a mix of supplied and omitted IDs. After acknowledgement, return the driver’s ObjectIds in input order and verify the inferred array element type. Verify the stored names, generated values, original session, ordered submission and unchanged caller inputs.
- [x] Check the effective write concern, all supplied fields and all omissions across the entire batch before running any defaults. Reject an empty batch, hidden extra fields, explicit undefined, sparse arrays and invalid later inputs. Check visible mistakes in TypeScript. Observe zero factory invocations and zero driver calls on input failure.
- [x] Apply factories once per omission with independent mutable values. Validate defaults recursively and check every complete document before submitting the batch. An invalid default reports the default phase. Input and default failures identify the first failing path and zero-based input index without exposing values. Neither reaches the driver.
- [x] An unexpected unacknowledged result fails in the result phase without returning IDs. Outside a transaction, trigger a duplicate key on the second of three valid inputs. Preserve the exact `MongoBulkWriteError`, code 11000, index 1 and inserted count 1. Only the first new order persists.
- [x] Explain that a network failure can leave the outcome unknown. Verify that MongoShape performs no automatic retry or rollback.

## Answer

`insertMany` accepts ordered batches and returns the acknowledged driver IDs in input order. It validates the full batch before running defaults or calling the driver, applies and recursively checks each default, and reports the first failing path and input index without values. The installed consumer checks confirm inferred ID array types, session identity, ordered submission and unchanged inputs. An unexpected unacknowledged result is rejected without IDs.

The real duplicate-key case preserves the exact `MongoBulkWriteError`, code 11000, index 1 and inserted count 1. Only the first new order persists. A separate controlled post-write network failure leaves the outcome unknown, with one driver call and no retry or rollback.

Frozen install, `pnpm check`, `pnpm build` and all 99 installed-consumer tests passed against MongoDB 8.0.40 with a replica set at `76c62f1`. The final integration tree matches that tested tree. `git diff --check 3767844..HEAD` passed. Verification used Node 24.21.0 and pnpm 12.10.1. Package versions include MongoDB driver 8.0.0, TypeScript 5.9.3 and Vitest 5.1.2.
