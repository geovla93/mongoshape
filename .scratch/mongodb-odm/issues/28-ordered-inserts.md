# 28: Import ordered batches

**What to build:** Import a nonempty ordered batch with `insertMany`. Let importers distinguish a batch rejected before submission from a driver failure that leaves some orders in storage.

**Blocked by:** 21 (Store arrays of values and documents)

**Status:** ready-for-agent

- [ ] Accept a mix of supplied and omitted IDs. After acknowledgement, return the driver’s ObjectIds in input order and verify the inferred array element type. Verify the stored names, generated values, original session, ordered submission and unchanged caller inputs.
- [ ] Check the effective write concern, all supplied fields and all omissions across the entire batch before running any defaults. Reject an empty batch, hidden extra fields, explicit undefined, sparse arrays and invalid later inputs. Check visible mistakes in TypeScript. Observe zero factory invocations and zero driver calls on input failure.
- [ ] Apply factories once per omission with independent mutable values. Validate defaults recursively and check every complete document before submitting the batch. An invalid default reports the default phase. Input and default failures identify the first failing path and zero-based input index without exposing values. Neither reaches the driver.
- [ ] An unexpected unacknowledged result fails in the result phase without returning IDs. Outside a transaction, trigger a duplicate key on the second of three valid inputs. Preserve the exact `MongoBulkWriteError`, code 11000, index 1 and inserted count 1. Only the first new order persists.
- [ ] Explain that a network failure can leave the outcome unknown. Verify that MongoShape performs no automatic retry or rollback.
