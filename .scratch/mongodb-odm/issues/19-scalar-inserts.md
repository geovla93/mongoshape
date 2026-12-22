# 19: Insert and read scalar values

**What to build:** Insert a flat order with an imported or generated ID and read it back through the same collection definition. The application can continue using its own driver values and decoding preferences.

**Blocked by:** 18 (Install MongoShape and find an order by ID)

**Status:** ready-for-agent

- [ ] `InferCollectionInput` and `InferCollectionSelect` use application names. For a definition of required scalar fields, only the root ID may be omitted on insert. An ordinary ObjectId field remains required. `insertOne` returns the supplied ObjectId or a fresh distinct one, preserves its input and accepts an explicit session.
- [ ] Round-trip string, number, boolean, date and literal string choices via `oneOf`, plus the application driver’s ObjectId, Decimal128, Binary and UUID. Assert exact types and inspect the stored document directly. The stored name can be the first argument of each field constructor.
- [ ] In the alternate definition, application fields `customerId` and `customer_id` target `customer_id` and `legacy_id` respectively. Distinct test values survive both directions with exactly one mapping.
- [ ] TypeScript rejects an unvalidated `unknown` body, a string amount, an invalid status and visible extra keys. Show how callers narrow first. Hidden keys, wrong values, missing fields and unsupported options reject before a driver operation. Validate the complete prepared document before submission.
- [ ] Check effective write concern before preparation. Writes with inherited `w: 0` fail in the input phase while reads still work. An acknowledged database override or explicitly acknowledged transaction permits the write. A controlled unacknowledged result fails in the result phase without an ID. Propagate driver errors unchanged.
- [ ] With client-side `useBigInt64` enabled, a direct read, typed read and direct reread of the same integer produce `45n`, `45` and `45n`. A decoded Long fails a number field.
