# What evidence will demonstrate the first release's guarantees?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 05, 07, 11, 13, 15, 16
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which examples and checks must the spec require before a release can claim type safety?

Pair successful TypeScript calls and exact inferred results with expected compile errors and observable MongoDB outcomes. Include a document that violates the definition, a partial read and the paid-order pipeline. How will the checks detect a regression that silently permits arbitrary values?

Show how the [chosen collection declaration](08-collection-definition.md) preserves mapped names through an insert and full read, including the root ID and nested postal code. How will the checks catch conflicting stored names and invalid root IDs before any database operation? Include rejection of an unvalidated `unknown` insert input.

For [How should a typed query or write read at the call site?](11-query-api.md), compare a literal `{}` with a filter that becomes empty at runtime. How will the checks show that both match every document on multi-document writes, fail on single-document writes and cannot authorize a nested change? Include a parent condition inside OR and distinguish a missing array, a null array and an array containing null.

For [How should field name mapping work across operations?](17-field-name-mapping.md), compare the typed lookup with the direct driver result. How will the checks distinguish an undeclared stored spelling from a valid application name shared with another field's stored name? Verify the two paths on a nested failure, the target of a guarded update and the names used after copying an address or projecting a group key.

How will the checks show that invalid inputs and defaults never reach the driver, a runtime projection checks the selected branch, and an invalid row produces a structured error without exposing raw values? Contrast this with a valid grouped result that hides a malformed source amount.

For [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md), how will the examples distinguish a missing required customer ID from a nullable group key, a returned `Long` from a number, and an absent projected field from an explicitly null value? Include a repeated group and a sort that is invalid for one projection alternative.

For [How should a pipeline expose fields after each stage?](13-pipeline-api.md), how will the checks verify completion and errors on a saved method chain? Compare the fields available after grouping and after renaming the key. Check that `toArray()` and `for await` expose the same row type and both use the session supplied to `aggregate`.

For [Which forms of query reuse must preserve inference?](15-query-reuse.md), compare inline and returned filters, projections and stage arguments. How will the checks catch a conditional address check inside AND, an extra projection key, a computed or widened selection that exposes the full order and a widened group reference? Check a saved condition before and after grouping. Compare completion and diagnostic readability with inline calls. How will consuming two branches in different orders prove that both inherit the session and neither changes the other or the source pipeline?

Which checks demonstrate the driver contract in [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md) Include duplicate collection names, independent bindings, scoped BSON decoding, repeated reads after a filter changes and cursor cleanup on failure or early exit. Show a typed write and direct driver call sharing a transaction, rejection of inherited `w: 0` before defaults and a duplicate key partway through an ordered insert.

For [How can an application adopt MongoShape while older orders lack declared fields?](16-existing-orders.md), how will the checks distinguish a missing address from a stored `null` under both definitions? Show the customer list and a successful status update followed by a failed full read of the same order with a string amount.

Cover both a fresh installation and adoption alongside an existing driver. Which combinations of Node, compiler, module resolution, driver and server will demonstrate the agreed support ranges? Show that each application can import the published package, use its driver's BSON values and run the paid-order example with the required compiler settings.

## Depends on

- [Which environments must the npm package support?](05-compatibility.md)
- [When should the library validate data?](07-runtime-validation.md)
- [How should a typed query or write read at the call site?](11-query-api.md)
- [How should a pipeline expose fields after each stage?](13-pipeline-api.md)
- [Which forms of query reuse must preserve inference?](15-query-reuse.md)
- [How can an application adopt MongoShape while older orders lack declared fields?](16-existing-orders.md)

## Answer

Every agreed example is a release check. For each one, record the application call, the expected inferred type or diagnostic, the observable outcome where applicable and the actual result. A missing check, a failed check or an unresolved editor regression blocks release. The earlier prototypes identify cases to test. They used stand-in declarations or simulated data and cannot establish that the package passes.

### One npm package in two applications

Build one npm tarball and install those same bytes in isolated ESM applications outside the repository. Record the tarball identity, exact dependency and environment versions, results for each combination below and the editor review. Use only public imports from `mongoshape` and the application's `mongodb`. Check the package's engines and driver peer ranges against [Which environments must the npm package support?](05-compatibility.md).

- **Existing shop.** Start with a reproducible TypeScript application that already uses the selected driver. Run its direct driver calls, add only MongoShape, then rerun the same calls alongside the typed ones. Verify the driver version is unchanged and both paths share one driver installation. Use this application for the full suites and the older orders below.
- **Fresh application.** Install the tarball and driver 8 together. Repeat the public import, BSON and paid-order checks in every driver 8 combination, including the minimum-version run.

Both applications must resolve the public declarations with `skipLibCheck: false`, target ES2022, include matching Node types and enable `strict`, `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. Use the application's own `ObjectId`, `Decimal128`, `Binary` and `UUID` without a separate BSON install. Verify their types and round trips. Compile the paid-order example, reject a discarded field and run the successful example on Node.

| Coverage | Combinations | Required evidence |
| --- | --- | --- |
| Compiler | TypeScript 5.9, 6.0, 7.0 and 7.1 × NodeNext/NodeNext and ESNext/bundler × drivers 7 and 8 | Full type suite in all 16 combinations. Run the emitted paid-order example on a supported Node and server pair. |
| Database | Node 22, 24 and 26 × drivers 7 and 8 × MongoDB Server 8.0, 8.3 and 9.0 | Full runtime suite in all 18 combinations against real replica sets. Compile the application with a supported TypeScript configuration. |
| Minimum versions | Node 22.24.0, TypeScript 5.9 and Server 8.0 with driver 7.6.0, then 8.0.0 | Two additional end-to-end runs covering installation, compilation, BSON and paid orders. Use the earliest supported stable patches of the compiler and server lines. |

Use the latest supported patch on each line for the two matrices. Record the versions used for the other components too. A compiler combination and a database combination can share a run when it exercises both sets of checks.

### Proving inference and editor behavior

Follow [What must type safety guarantee?](01-type-safety.md) and [Which forms of query reuse must preserve inference?](15-query-reuse.md).

1. Compile valid calls without casts, duplicate application interfaces or supplied result types. Independently assert exact keys, literals, optionality, nullability and complete union alternatives on the inferred values. Compare array elements and `for await` variables separately. An unchecked `rows[0].total` must fail until the caller establishes the row exists.
2. Check explicitly for `any` at the result, row, field, nested field and element levels. A control that substitutes `any` for `total` or `shipping.postalCode` must fail the assertion. Pair each narrow result with an invalid access so a full order, `unknown` or an open index signature cannot silently pass. Check input types by trying invalid values as well.
3. Give each invalid call a valid counterpart. Require a diagnostic on the marked key, value or consuming argument and reject unrelated errors. A failure elsewhere cannot satisfy the case. Exercise invalid runtime inputs independently through JavaScript or keys hidden by an annotation.
4. Automate field completions and diagnostic locations on **each compiler line**. On 5.9 and 7.1 also compare inline, saved and function-returned calls by hand. Record whether completion stays responsive and diagnostics identify the offending field, missing condition or widened value. Exact messages, codes and fixed latency limits are outside the guarantee.

| Context | Must work | Must fail |
| --- | --- | --- |
| Filter | Inline, saved or returned customer equality and a literal `"paid"` retained with `satisfies` | `statuz` alongside a valid key, a widened status or an arbitrary field name |
| Projection excluding the ID | Customer only gives `{ customerId: string }`. Choosing between complete selections gives `{ customerId: string } \| { amount: number }`. Narrow before access. `findOne` also permits `null`. | Direct amount access on either the customer row or the unnarrowed union, an extra key on any branch, widened flags, a broad annotation or a computed key that loses the alternatives |
| Saved or returned group | A literal group object retains its references. After grouping, offer `_id` and `total` as fields. A saved threshold works here. | A widened group reference at `group`, the threshold before grouping, or `id`, `customerId`, `status` or `amount` after grouping |
| Later stages | After renaming the group key, offer `customerId` and `total`. After copying an address, offer `destination.postalCode`. | Sorting on the removed `_id`, sorting by `total` if one alternative omits it, or creating `customer_id` while keeping the field stored under that name |

### Observing failures and stored data

Seed isolated collections through the driver, including documents that typed inserts would reject. Compare typed results with direct reads using stored names. Sort with a unique tie-breaker when row position matters and compare unordered results by contents otherwise. Observe driver method calls, commands, sessions, default invocations and cursor closure. Assert zero driver operation calls for every invalid input or default. An unchanged collection alone cannot prove that no call occurred. Use controlled failures for hard-to-produce driver responses.

**Declarations and inserts.** Exercise [How should developers declare a collection?](08-collection-definition.md) and every omission, null and default case in [How do insert and read documents differ?](06-document-shapes.md).

- Assert the exact inferred insert input and full read. TypeScript must reject an unvalidated `unknown` insert, a string amount, an invalid status default and explicit `undefined`. Exercise both valid ID spellings. Reject a missing or duplicate root ID, a non-ObjectId root ID, any root ID modifier and conflicting sibling stored names in TypeScript when visible and at construction before database work.
- Insert with a supplied ID and an address. Verify `_id`, `customer_id` and `shipping_address.postal_code` through the driver and `id`, `customerId` and `shipping.postalCode` on a full read. Omission generates fresh IDs, `"open"` and the declared shipping default. Check input immutability, independent mutable defaults, recursive defaults once per omission and no child defaults under an absent or null parent.
- An invalid supplied value anywhere in a batch, including a hidden extra key, sparse array or undefined element, prevents all defaults and driver writes. A factory returning an invalid value fails in the default phase before any write. Check the failing input index. A successful batch returns IDs in input order.

**Reads and validation.** Use the four orders from [How can an application adopt MongoShape while older orders lack declared fields?](16-existing-orders.md) under separate bindings. Apply [When should the library validate data?](07-runtime-validation.md).

- A missing address stays absent under optional shipping and fails at `shipping` under required nullable shipping. An explicit null survives either full read. Selecting only the postal code omits either parent. Both definitions write null when shipping is omitted on a new insert.
- Projecting only customer IDs gives four rows, including two for `"c1"`. Distinct customer IDs give three strings. Updating the last order to paid matches and modifies one document. Confirm directly that its amount remains `"45"`. A full read and an amount-only read of that ID both fail at `amount`. No default, coercion or automatic retry repairs it.
- Run both runtime projection choices. Selecting the customer succeeds on the malformed order. Selecting the amount fails. Also supply a row valid only for the unchosen branch and require rejection. Verify undeclared returned fields are omitted recursively while stored data stays intact.
- Put two valid rows before a malformed third row. `toArray()` rejects the whole result. Iteration yields two rows then fails. Both must report the first failure as a `MongoShapeValidationError` with matching operation, result phase, zero-based `rowIndex: 2`, path, reason, expected type and actual kind or absence. Check indices within arrays and both paths when mapped. Check messages and error details for leaked raw values. Distinguish synchronous lazy input errors, rejected immediate operations and original driver errors.

**Filters and writes.** Cover all four reads, six writes, supported operators, result types, empty results and rejected operations from [Which read and write operations belong in the first release?](09-operation-coverage.md) using [How should a typed query or write read at the call site?](11-query-api.md).

- Compare a literal `{}` with a filter that loses its last condition at runtime. Start each case with three open orders. For either filter, setting status to paid with `updateMany` matches and modifies all three, preserving their IDs. On a fresh copy, `deleteMany` returns 3 and leaves no orders. Single-document updates and deletes reject a visibly empty filter at compile time and either empty value before sending. Neither empty filter permits an unguarded nested change.
- Require the parent condition for every possible filter. Accept a returned `$ne: null` or literal `$hasValue: true` outside OR, including within AND. Reject presence alone, a widened boolean, a guard only inside OR even in every branch, and an AND whose only guard can disappear. An additional unconditional guard outside OR suffices. Reject a numeric postal code even with the guard. Verify zero matches for missing and null parents.
- Seed missing `tags`, `null`, `[]` and `[null]`. Check that `$exists: false`, `$isNull: true` and `$contains: null` each select just the intended document. The empty array matches none of the three. Check whole-array writes and rejection of element paths.

**Mapped paths.** Follow [How should field name mapping work across operations?](17-field-name-mapping.md). Compare the same typed and direct projected lookup. Inspect the guarded update command and stored document to verify the parent test targets `shipping_address` and only `shipping_address.postal_code` changes. Report both that path and `shipping.postalCode` on a nested failure. Omit `storedPath` for an unknown or unchanged spelling.

Reject stored and mixed spellings such as `customer_id` and `shipping.postal_code` in the standard definition. In the alternate definition where application `customer_id` maps to `legacy_id`, give the two fields different values and confirm each maps exactly once in both directions. An extra stored application spelling cannot supply a missing declared stored key.

### Paid orders and pipeline branches

Use [How should a pipeline expose fields after each stage?](13-pipeline-api.md) and [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md). Observe the commands and final rows for all six stages, including repeated stages.

| Input or operation | Evidence |
| --- | --- |
| Paid amounts 65 and 45 for `"c1"`, 65 for `"c2"`, plus an open order for `"c2"` worth 45 | Match paid orders, group on `"$customerId"` and sum `"$amount"`. Verify the stored reference `"$customer_id"`. The threshold `total >= 100` returns just `{ _id: "c1", total: 110 }`. Infer `{ _id: string, total: number }[]` from `toArray()` and the same element type from `for await`. |
| Repeat grouping after the threshold | Group by null, sum the surviving totals and count customers. Expect `{ _id: null, sum: 110, customers: 1 }`. No incoming rows give no groups. |
| Older paid amounts 65 and `"45"` | Verify total 65 and count 2 through both paths. The threshold returns no rows and causes no validation error. Validating the final group cannot establish that every source amount contributed. |
| Missing required customer ID versus missing or null address | A returned null customer key fails at `_id`. Grouping by postal code accepts a null key with type `string \| null`. A discarded key is never validated. |
| Numeric representation | A small integer total decodes as a number. A BSON integer total of `9007199254740993` returned as `Long` fails at `total`. Check a valid decimal sum, reject nullable decimal paths and fail a returned numeric zero when `Decimal128` was expected. |
| Copies and aliases | A copied null address stays null. Copying its postal code omits the key. Test key presence explicitly. A later `destination.postalCode` targets `destination.postal_code`. Sorting on a renamed group key uses literal `customerId` and the final rows have type `{ customerId: string, total: number }[]`. |

Build two branches directly from the saved totals before filtering. Consume the qualifying branch, the ranked and renamed branch and the source, then reverse the order. The qualifying branch returns 110 alone. Ranked returns 110 then 65. The source retains both original groups. Swap array and async consumption. Verify a fresh cursor each time and the same explicit session supplied to `aggregate` on all executions.

### Driver and session checks

Use [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md).

- Check schema keys, invalid entries and duplicate stored collection names at compile time and synchronous binding, with no I/O. Bind the same schema to two databases and prove independent results. With `useBigInt64` enabled, compare direct `45n` with typed `45`, then repeat the direct read to prove its settings are unchanged.
- Build a lazy read, mutate its original filter and projection, consume it, add a matching order and consume again. Verify the original selection, newly visible data and separate cursors. Repeat for captured stage arguments. Check closure on exhaustion, early exit, validation failure and driver failure, including a cursor with unread batches. The application retains its client and session.
- In one transaction perform a typed update and a direct audit insert sequentially using the same session. Verify both persist on commit and neither persists on abort. Check inherited `w: 0` rejects a write before defaults or driver calls while reads work. Exercise an acknowledged database override and an explicitly acknowledged transaction. Inject `acknowledged: false` and require a result failure without IDs or counts.
- Cause a duplicate key on the second of three valid ordered inserts outside a transaction. Preserve the driver's original `MongoBulkWriteError`, code 11000, index 1 and inserted count 1. Confirm only the first new document persisted. Compare with a preparation failure where none were sent.

## Comments

**Resolved** — The developer confirmed all examples are release requirements, the two isolated applications, the split matrices and minimum-version runs, real MongoDB with targeted instrumentation, and automated and human editor checks. The reproducible shop settles the remaining adoption question. These checks are specified for the release. No package was built, installed or tested in this planning session.
