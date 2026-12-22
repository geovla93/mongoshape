# 18: Install MongoShape and find an order by ID

**What to build:** Install the ESM package in a TypeScript application, bind a database schema to an existing MongoDB database and find an order by its ObjectId. Seed the order through the driver. A missing order and an invalid order have distinct outcomes.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] An isolated Node application installs a local npm tarball of `mongoshape` with driver 8, uses only public imports and runs the lookup against a real MongoDB replica set. The package declares Node `^22.24.0 || ^24.0.0 || ^26.0.0` and driver peer `^7.6.0 || ^8.0.0`. The application owns the client, database and single driver installation.
- [ ] Document fresh and existing installations, upgrading unsupported versions and using the driver directly with stored names. Compile at ES2022 with matching Node types, strict checking, exact optional properties, checked indexed access and full declaration checking.
- [ ] Declare a flat order through `collection`, `objectId`, `string` and `number`. Accept `id` mapped to `_id` and an unmapped `_id` as the two root ObjectId spellings. Reject a missing, duplicate or wrong-type root ID, empty segments, dots, leading dollar signs, null characters and duplicate sibling stored names. Visible mistakes fail compilation and all structural mistakes throw synchronously without database work.
- [ ] Binding with `mongoshape` is synchronous and performs no I/O. Only schema keys appear on the binding. `shopOrders` targets `orders` independently in two databases. Reject non-definitions and duplicate stored collections in TypeScript and at binding.
- [ ] `findOne` accepts a filter on `id` and an optional session in the options. Verify the command targets `_id` and uses the same session. A match returns a plain document with required `id`, `customerId` and `amount`. A miss returns null. Check the exact inferred union. Omit undeclared stored fields, reject a missing mapped field even when its application spelling is present and leave storage intact.
- [ ] Invalid arguments or unsupported options reject the promise before any driver operation. A string amount fails without coercion. The first `MongoShapeValidationError` is identifiable by `instanceof` and reports operation, input or result phase, application path, reason, expectation and actual kind or absence. Include a stored path only when known and different. Expose no raw values. Preserve original driver errors.
- [ ] Pair valid calls with diagnostics at the invalid key, value or consuming argument. Assert exact public types without `any`, casts or caller-supplied result types. Record actual driver calls and exercise invalid JavaScript inputs separately.
