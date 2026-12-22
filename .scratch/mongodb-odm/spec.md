# MongoShape first npm release

Label: ready-for-agent

## Problem Statement

A shop keeps orders in MongoDB. Its TypeScript application needs an insert form, a customer list, a payment update and a report of customers with at least 100 in paid orders. Each operation uses different fields. Describing an order once with the driver still leaves the developer to check dotted paths, tell TypeScript what a projection returns and keep a handwritten report type in sync with every stage.

TypeScript can accept `row.amount` even when a projection returned only the customer ID. Other mistakes look like legitimate business results. Matching on `status` after grouping can empty the report. An older order with a string amount can produce a plausible but incomplete customer total. The developer needs to know which mistakes the editor catches, what a successful read establishes and when the shop must check its stored data.

## Solution

Install `mongoshape` alongside the application's MongoDB driver. Define each collection once, bind the database schema to the application's database and work with plain documents using application field names. MongoShape infers insert inputs, full reads and the results of individual queries. It checks the fields available at each stage of an aggregation pipeline, including stages added later to a saved pipeline.

The shop can start with customer lists and payment updates while older orders still lack shipping information. A validated read checks exactly what the operation returns. Selecting a malformed amount fails with a field-specific error. A report that returns a numeric total can still have skipped that amount. The shop must ensure its source amounts are valid before relying on the totals.

## User Stories

1. As a TypeScript developer, I want to install MongoShape and the driver in a fresh Node application, so that I can compile and run my first query from public imports.
2. As an existing driver user, I want to add MongoShape without changing my compatible driver, so that both paths accept the same BSON values.
3. As a shop developer, I want to derive the insert input and full read from one collection definition, so that a field change reaches both operations.
4. As a shop developer, I want to reuse an address definition for shipping and billing, so that the postal code mapping stays consistent while each parent can have different requirements.
5. As a developer adopting an existing collection, I want to use application field names everywhere, so that I can keep the stored field names intact.
6. As a schema author, I want invalid identifiers and conflicting names caught during declaration, so that mistakes surface before the application contacts MongoDB.
7. As an importer, I want to preserve supplied order IDs and generate missing ones, so that existing references survive and new orders get distinct IDs.
8. As an API developer, I want an inferred insert input for narrowing request bodies, so that unchecked input cannot go straight into a typed insert.
9. As a checkout developer, I want insert defaults to fill omitted fields independently for each order, so that new orders start complete without changing my input.
10. As a shop developer, I want to distinguish an absent shipping address from an explicit null, so that I can display older orders accurately.
11. As a schema author, I want separate rules for an array and its elements, so that I can distinguish missing tags, null tags, an empty list and a list containing null.
12. As an application developer, I want to bind one database schema to separate databases, so that each bound collection uses the intended database.
13. As a customer support developer, I want to find an order by ID and handle a missing match, so that I can distinguish a missing order from invalid data.
14. As a shop developer, I want a projection to expose only the selected fields, so that my customer list cannot accidentally use an amount.
15. As a report developer, I want a runtime choice of columns to retain each possible row shape, so that TypeScript prompts me to narrow before accessing a field.
16. As a search developer, I want filters checked against nested field paths and their values, so that a misspelling in a saved condition cannot silently change my results.
17. As a search developer, I want to sort by fields omitted from the page and specify a tie-breaker, so that I can request a predictable page with a small result.
18. As a report developer, I want counts and distinct scalar values independent of paging, so that I can show the size of the full selection and its unique customers.
19. As an importer, I want a whole batch checked before submission, so that an invalid input or default prevents every insert in that batch.
20. As a payments developer, I want to change a confirmed payment status without loading the order, so that an unrelated legacy field does not prevent the change.
21. As a fulfilment developer, I want a nested change to require a usable address, so that setting a postal code cannot create an incomplete address.
22. As a shop developer, I want to remove optional fields and increment required numeric fields, so that unrelated stored values stay intact.
23. As an operator, I want explicit rules for empty filters on single and multi-document writes, so that I know when a dynamic filter can affect the entire collection.
24. As a payments developer, I want matched and modified counts separately, so that I can distinguish an already-paid order from an unknown one.
25. As a shop developer, I want the deleted count from a single or multi-document delete, so that I can report exactly how many orders were removed.
26. As a report developer, I want to group paid orders by customer and filter on the computed total, so that I can identify qualifying customers without declaring the result type.
27. As a report developer, I want completion to follow each stage, so that a discarded order field is caught before I run the report.
28. As a report developer, I want to rank customers, rename a group key and group again, so that I can build a leaderboard and a summary from the same totals.
29. As a report developer, I want copied documents to keep their inner field name mappings, so that I can continue querying nested fields under an output alias.
30. As a TypeScript developer, I want to share conditions, projections and stage arguments through ordinary functions, so that extracting a query preserves its checks.
31. As a report developer, I want independent pipeline branches, so that running a filtered report leaves the original and ranked reports unchanged.
32. As an application developer, I want arrays and async iteration to expose the same validated row type, so that I can choose how much data to hold in memory.
33. As an application developer, I want to consume a saved query again and stop iteration early, so that I can see new matches and release unused cursors.
34. As a payments developer, I want a typed update and a direct audit insert to share my session, so that I can commit or abort them together.
35. As a driver user, I want to retain direct access to my database and decoding settings, so that I can use options outside MongoShape's supported operations.
36. As an importer, I want acknowledged results and original driver errors with partial results, so that I can investigate a failed write before deciding whether to retry.
37. As a maintainer, I want validation failures to identify the operation, phase, row and both field paths without exposing values, so that I can diagnose bad data safely.
38. As a shop analyst, I want examples of valid groups computed from invalid orders, so that I know when the source data needs separate checks.
39. As a release maintainer, I want reproducible checks of the packaged library in new and existing applications, so that support claims reflect what consumers install.

## Implementation Decisions

### Installation and type guarantees

- Publish ESM with public declarations under `mongoshape`. In a fresh application use `npm install mongoshape mongodb@^8` and add a supported TypeScript version and matching `@types/node` as development dependencies. In an existing compatible application use `npm install mongoshape`. Share one driver installation and take BSON values from `mongodb`.
- Declare Node `^22.24.0 || ^24.0.0 || ^26.0.0` in `engines` and `mongodb` `^7.6.0 || ^8.0.0` as a peer dependency. Target MongoDB Server 8.0.x, 8.3.x and 9.0.x. Document upgrading incompatible versions before installation. Package managers may warn or fail. Overriding a conflict carries no support guarantee.
- Support TypeScript 5.9.x, 6.0.x, 7.0.x and 7.1.x. Pair `module` and `moduleResolution` as NodeNext/NodeNext or ESNext/bundler for Node applications. Target ES2022 or newer and include `node` in `types`. Declarations must resolve with `skipLibCheck` off.
- Require `strict`, `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` for the type guarantees. Document these prerequisites. Omission differs from explicit `undefined` and indexed access requires checking that the row exists.
- Infer supported operations without duplicate document interfaces, casts or caller-supplied result types. Check every visible key, path, operator, value and option, including every alternative in saved and function-returned arguments. The application must narrow arbitrary names and validate or narrow `unknown` request bodies. An annotation can hide keys and an assertion or `any` can bypass static checks. Always check actual inputs again at runtime.
- Preserve known fields and complete alternatives. Use `unknown` only for an opaque value of an otherwise supported operation, extending it to the whole row only if the whole shape is opaque. Reject unsupported operations and arguments that lost information needed for checking or inference. Never fall back to `any` or a full document.

### Collection definition and inferred documents

The collection definition prototype settled the named constructors, stored name position and two type helpers. This is the standard orders definition throughout the spec.

```ts
import {
  collection, objectId, string, number, oneOf, object,
  type InferCollectionInput, type InferCollectionSelect
} from "mongoshape"

const address = { postalCode: string("postal_code") }
const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]).default("open"),
  shipping: object("shipping_address", address).nullable()
})

type NewOrder = InferCollectionInput<typeof orders>
type Order = InferCollectionSelect<typeof orders>
```

Both helpers use application names. Here `Address` stands for the inferred embedded document `{ postalCode: string }`.

| Application field | Stored field | Insert input (`NewOrder`) | Full read (`Order`) |
| --- | --- | --- | --- |
| `id` | `_id` | `id?: ObjectId` | `id: ObjectId` |
| `customerId` | `customer_id` | `customerId: string` | `customerId: string` |
| `amount` | `amount` | `amount: number` | `amount: number` |
| `status` | `status` | `status?: "open" \| "paid"` | `status: "open" \| "paid"` |
| `shipping` | `shipping_address` | `shipping?: Address \| null` | `shipping: Address \| null` |

- Export `string`, `number` and `boolean` for primitives and `date` for `Date`. The `objectId`, `decimal128`, `binary` and `uuid` constructors use the application driver's `ObjectId`, `Decimal128`, `Binary` and `UUID` types. Use `oneOf` for literal string choices, `object` for reusable field maps and `array` for elements. An optional stored name comes first. Reusing the address in `billing: object(address)` retains the postal code mapping and leaves billing required and non-nullable.
- Require exactly one root field stored as `_id`, declared as an unmodified ObjectId. Both `id: objectId("_id")` and `_id: objectId()` work. Preserve a supplied ID or generate a fresh one from the application's driver. Only this root ID is immutable. Ordinary ObjectId fields follow ordinary field rules. Embedded documents receive no automatic ID.
- Reject invalid root IDs, invalid names and duplicate sibling stored names, including collisions with unmapped keys. Check visible errors in TypeScript and enforce structural rules synchronously at construction. Do not execute default factories during declaration.

### Presence, nullability and insert defaults

Fields start required and non-nullable. Chain `.optional()` for absence, `.nullable()` for a present null and `.default(valueOrFactory)` for an insert default. The following rules apply without an explicit default.

| Full read field | Omitted on insert | Explicit null | Missing on a full read |
| --- | --- | --- | --- |
| `shipping: Address` | Reject | Reject | Reject |
| `shipping: Address \| null` | Write null | Accept | Reject |
| `shipping?: Address` | Leave absent | Reject | Accept |
| `shipping?: Address \| null` | Leave absent | Accept | Accept |

An explicit insert default takes precedence on omission and leaves the full read type unchanged. For the existing shop, use `object("shipping_address", address).nullable().optional().default(null)`. New orders get null on omission. Older orders may still lack the key. Checking `"shipping" in order` distinguishes absence from null. Explicit null overrides a default only on a nullable field. Explicit `undefined` always fails.

- Accept a constant or synchronous zero-argument factory matching the field's insert type. Run a factory once per omission and prepare fresh mutable values for each document. Apply defaults recursively to supplied and defaulted embedded documents and array elements. Skip children of an absent or null parent.
- An array and its elements have independent nullability. `array(string().nullable())` permits null elements. `array(string()).nullable()` permits a null array. Allow empty arrays. Reject sparse arrays and `undefined` elements.
- For one insert or a whole nonempty ordered batch, check all supplied fields, omissions and effective write concern before running any defaults. Prepare fresh documents, generate missing IDs, validate each default and check every complete document against its stored shape before sending any insert. Preserve caller input. A preparation failure prevents the entire batch from reaching the driver.
- Inserting `{ customerId: "c1", amount: 45 }` produces a fresh ID, `status: "open"` and `shipping: null`. A supplied `"paid"` overrides the status default. Reads and partial updates never apply insert defaults.

### Database schema and field name mapping

Import `mongoshape` from the public entry point and bind with `const db = mongoshape(nativeDb, { schema })`. Given `schema` of `{ shopOrders: orders, customers }`, `db.shopOrders` targets the stored collection `orders`. Accessing `db.orders` fails compilation. Binding is synchronous and performs no database I/O. Reject non-definition entries and duplicate stored collection names in TypeScript when visible and at binding for all callers. Bind the same schema independently to other databases. Use separate bindings for two interpretations of the same collection.

- Each application and stored field name is a single nonempty segment without dots, a leading `$` or a null character. Require unique sibling names within each set. Resolve each application field path in the current document, mapping each segment exactly once. Apply this to inserts, defaults, filters, projections, sorts, distinct values, changes and stage references. Map embedded documents recursively, including inside arrays. Field paths stop at arrays.
- Under the standard definition, reject `_id`, `customer_id`, `shipping_address.postal_code` and mixed `shipping.postal_code` in typed operations on orders. Read only the expected stored keys and return application names. An extra stored `customerId` cannot supply a missing `customer_id`.
- A different sibling may use a stored spelling as its application name. With `customerId` mapped to `customer_id` and `customer_id` mapped to `legacy_id`, the two application keys target different fields. Preserve their distinct values in both directions.
- The application creates and closes its `MongoClient`, owns its pool, `Db` and sessions, and keeps direct driver access. For an index hint or a legacy format, call `nativeDb.collection("orders")` using stored names. Only the driver's types and behavior apply there. The application handles validation on that path.

### Bound collection operations

Use plain MongoDB-shaped objects. The final options argument is optional on every operation. Only `session` passes through as a driver option. Reject unsupported options. Use `find()` for an unfiltered full read or `{}` for an empty read filter when passing options.

| Method and argument order | Result after consumption or awaiting | No matches |
| --- | --- | --- |
| `find(filter, options)` | Lazy full or projected documents | No rows |
| `findOne(filter, options)` | One full or projected document | `null` |
| `countDocuments(filter, options)` | Matching count as a number | `0` |
| `distinct(path, filter, options)` | Unique validated scalar values as an array | `[]` |
| `insertOne(input, options)` | `ObjectId` | No filter |
| `insertMany(inputs, options)` | `ObjectId[]` in input order | No filter |
| `updateOne(filter, change, options)`, `updateMany(filter, change, options)` | `{ matchedCount: number, modifiedCount: number }` | Both zero |
| `deleteOne(filter, options)`, `deleteMany(filter, options)` | Deleted count as a number | `0` |

### Filters, projections and ordering

Sibling conditions combine with AND. Allow nested nonempty `$and` and `$or` arrays. Use the same filter rules for reads, updates, deletes and pipeline matches against their current fields. Reserve comparisons to null for nullable fields. A filter never narrows the returned type. An order selected by `status: "paid"` still has the declared status union.

| Target | Conditions |
| --- | --- |
| Any declared path | `$exists` tests key presence, including a present null. |
| Scalar field | Direct equality, `$eq`, `$ne`, `$in` and `$nin`. Check each list member against the non-null field type. |
| Number, Decimal128, date, string or literal string choice | Also `$lt`, `$lte`, `$gt` and `$gte` with the field's own type. |
| Nullable scalar or embedded document | Equality to null includes missing keys. `$ne: null` requires a present non-null value. |
| Nullable field, including an array | `$isNull: true` tests the field's own stored null. |
| Embedded document | `$hasValue: true` requires a present non-null parent, including a parent that only permits omission. |
| Array of scalars | `$contains` tests one element of its declared type. Null requires nullable elements. |

The query prototype places `projection` inline on both document reads. It also fixes the session position and the two ways to consume `find`.

```ts
const query = db.shopOrders.find({ status: "paid" }, {
  projection: { id: 0, customerId: 1 },
  session
})
const customerRows = await query.toArray() // { customerId: string }[]
for await (const row of query) {
  console.log(row.customerId)      // row.amount fails to compile
}
```

- Include with `1` or exclude with `0`. Keep the ID by default. Only the ID may differ from the projection mode. Reject overlapping paths such as `shipping` and `shipping.postalCode`. Select or exclude an array as a whole. Excluding just `amount` from `findOne` gives `Omit<Order, "amount"> | null`.
- Selecting the whole address preserves its declared optionality and nullability. With the ID excluded, selecting only `shipping.postalCode` gives `{ shipping?: { postalCode: string } }` under either shipping definition. A missing or null parent is absent from this nested inclusion. A returned object must contain a valid postal code. A nested exclusion preserves a null parent.
- Narrow an arbitrary field name first. Choosing between `{ id: 0, customerId: 1 }` and `{ id: 0, amount: 1 }` gives `{ customerId: string } | { amount: number }` per row. Narrow with `"amount" in row` before accessing the amount. `findOne` also permits null. Validate against the projection actually chosen for this execution.
- Both reads accept `sort` on one or more scalar paths, including omitted fields. Apply keys in caller order, `1` ascending and `-1` descending. For a customer page use `{ amount: -1, id: 1 }`. Add no tie-breaker. Only `find` accepts a nonnegative integer `skip` and a positive integer `limit` among these reads.
- Counts and distinct values use their own filter without paging. `distinct("shipping.postalCode", {}, { session })` returns `string[]`. Skip missing paths, include explicit null only at a nullable leaf and never add `undefined`. Reject the entire result if any returned value fails validation.

### Write scope and partial updates

**An empty filter on `updateMany` or `deleteMany` targets every document.** A filter that loses its last condition at runtime has exactly the same effect as literal `{}`. Applications targeting a particular customer must check that condition before the call. Require a filter argument on every update and delete. Reject visibly empty filters on `updateOne` and `deleteOne` at compile time and all empty filters on those methods before sending. With several matches either method can affect any one of them.

The query prototype pairs a nested change with a condition on its parent in the same write.

```ts
const result = await db.shopOrders.updateOne(
  { id: orderId, shipping: { $ne: null } },
  { $set: { "shipping.postalCode": "11527" } },
  { session }
)
```

- Check the filter and changes without fetching the document. For every optional or nullable ancestor require literal `$hasValue: true` or, for a nullable ancestor, `$ne: null`. Each possible filter must require it outside any `$or`. Sibling conditions and unconditional conditions in `$and` qualify. Presence alone, a widened boolean, an optional condition in AND or a condition repeated only inside every OR branch fails. An unconditional condition elsewhere outside OR suffices.
- An empty filter cannot authorize such a nested change. Report a missing condition on the changed path and identify the parent. A valid condition gives zero matches for an absent or null address. Set a complete address to create it. A numeric postal code remains invalid with a correct condition.
- `$set` accepts the stored shape expressed with application names, including complete embedded documents and whole arrays. Permit null only on nullable fields. `$unset` with `1` removes only optional fields, including optional fields with defaults. Use `$inc` only on required, non-nullable number or Decimal128 fields with an increment of the same type.
- Reject empty changes, repeated paths, ancestor/descendant conflicts, root ID changes and explicit `undefined`. Leave other fields unchanged. Setting a paid order to paid can match one and modify zero. Zero matches is a successful write.

### Execution, sessions and failures

- `find` and aggregation are lazy. Validate and capture inputs synchronously as the query is built. Invalid inputs throw immediately. Mutating a supplied filter, projection or stage argument later leaves the query unchanged. Each `toArray()` or async iteration opens a new cursor, can observe new data and closes the cursor on exhaustion, early exit or failure. Other operations start on invocation and reject their promises on failure.
- Pass an explicit `ClientSession` from the same client through unchanged. Its state at execution governs. Consume lazy queries within the intended transaction. The application starts and ends sessions, executes transactional operations sequentially and controls commit or abort. MongoShape adds no automatic transaction or retry loop.
- Scope standard BSON decoding to typed operations. Preserve the application's handles and settings. A value that remains a `Long` cannot satisfy a number field. Never coerce data.
- Before a write check the effective write concern. Inherited `w: 0` fails in the input phase before defaults or driver calls. Reads remain available. An acknowledged database override or an explicitly acknowledged transaction permits the write. Transaction write concern governs inside the transaction and success remains provisional until commit. Unexpected `acknowledged: false` fails in the result phase without returning IDs or counts.
- Validate typed inputs recursively, rejecting undeclared keys. Check each returned document against the operation's output shape before exposing it. Omit undeclared returned fields recursively without changing stored data. Reject the entire array on the first failure. Iteration stops before yielding the failing row and leaves earlier rows delivered. Never skip invalid rows.
- Export `MongoShapeValidationError` for `instanceof` checks. Report the first failure with `operation`, `phase` (`input`, `default` or `result`), application `path`, `reason`, `expected` and `actual` kind or absence. Include zero-based `rowIndex` when applicable, including a failing batch input. Include `storedPath` only when known and different. Preserve array indices in both paths. Omit raw values from details and messages.
- Propagate original driver errors with their identity and partial results. Ordered inserts stop on a write error. Earlier inserts or part of a multi-document update may have succeeded. A network failure can leave the outcome unknown. A rejection gives no assurance of rollback.

### Paid orders and the aggregation pipeline

Start at `db.shopOrders.aggregate()` or supply the session once at `aggregate({ session })`. An empty pipeline behaves like a full read. Each stage returns a new lazy pipeline. Use application paths as keys and prefix value references with `$`. This example adapts the pipeline prototype to show the ranked and qualifying branches starting from the same saved totals.

```ts
const totals = db.shopOrders.aggregate({ session })
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })

const qualifying = totals.match({ total: { $gte: 100 } })
const rows = await qualifying.toArray() // { _id: string, total: number }[]

const ranked = totals.sort({ total: -1, _id: 1 })
  .limit(10)
  .project({ _id: 0, customerId: "$_id", total: 1 })

const summary = qualifying.group({
  _id: null, sum: { $sum: "$total" }, customers: { $count: {} }
})
```

The first group sends `"$customer_id"` to MongoDB. Its `_id` is the customer string. The editor offers only `_id` and `total` as fields on `totals`. In particular, `totals.match({ status: "paid" })` must fail at `status`. The order's `id`, `customerId` and `amount` are also gone.

- Async iteration of `qualifying` gives the same row type as the array. With paid amounts 65 and 45 for `"c1"`, the group passes the threshold with total 110. With 65 and `"45"`, the sum ignores the string and the group disappears without a validation error.
- On `ranked`, offer `customerId` and `total` and reject sorting by `_id`. The new `customerId` sorts by its literal stored name. Infer `{ customerId: string, total: number }[]` from `ranked.toArray()` after awaiting it.
- Infer `{ _id: null, sum: number, customers: number }` per row of `summary`.

All six stages may repeat. Each consumes only the preceding stage's fields. Check stage arguments at construction and validate only the final rows on consumption.

| Stage | Contract |
| --- | --- |
| `match` | Apply read filter rules. Preserve shape and field name mapping. |
| `sort` | Order by 1–32 distinct current scalar paths with directions `1` or `-1`. Preserve shape and mapping. |
| `skip`, `limit` | Require nonnegative and positive safe integers respectively. Preserve shape, mapping and order. Sorting is optional. For predictable pages supply a unique tie-breaker. |
| `group` | Replace the incoming fields and mapping with a required `_id` group key and zero or more named accumulator results. Emit one row per group in unspecified order. Empty input yields no groups, even with a null key. |
| `project` | Apply a nonempty read-style projection to the current row. Keep selected mappings and the current ID by default if present. Inclusion can also copy fields to top-level output aliases. Dropping the ID leaves it unavailable until another group creates a key. |

**Group keys and accumulators**

- Group by one scalar reference, or use literal null to combine all incoming rows into one group. Preserve the scalar type, including literals and BSON types. If the leaf or a parent is optional or nullable, add null to the key type. Missing and null values share a group. Grouping by `"$shipping.postalCode"` gives a required `_id: string | null`.
- `$sum` of a number path gives a number. Optional and nullable paths are allowed. Missing and null values contribute nothing. A nonempty group with no numeric amounts gets zero. For Decimal128 require the leaf and all parents to be required and non-nullable and expect Decimal128. Reject sums over other types.
- `$count: {}` counts every incoming row in a group as a number, including rows skipped by a sum. A later group can consume earlier keys and accumulator results.
- Decoded values determine success. A returned null key for a required customer fails at `_id`. A returned `Long` fails a numeric total or count. A plain zero fails a Decimal128 result. Discarded keys and intermediate rows receive no validation. A JavaScript number carries no promise of exact arithmetic or safe integer precision.

**Copies and output aliases**

- Resolve all references against the incoming row. Sibling expressions cannot read new aliases. A reference to an existing name reads the incoming value. Keep the source only when selected or included by default.
- A new top-level alias uses its literal name in both sets of names. Apply field name restrictions, reserve `_id` and reject duplicate or overlapping output paths. Check collisions in application and stored names against all surviving fields, including a retained ID. Keeping `customerId` blocks alias `customer_id`. Dropping the source frees the alias. A reused `id` after dropping the order ID is ordinary.
- Copy any available field, preserving its current selection, inner mappings, optionality, nullability and array element types. A missing leaf or absent or null parent omits the copy. A present null leaf stays null. Copy arrays whole.
- With standard shipping and the ID excluded, `destination: "$shipping"` gives `destination: Address | null`. Later `destination.postalCode` targets `destination.postal_code`. Copying `postal: "$shipping.postalCode"` instead gives `postal?: string`.

### Reuse and editor behavior

- Support inline values, saved objects and ordinary functions returning filters, projections, stage arguments or lazy queries. A saved customer equality accepts a string. For simple status equality, `{ status: "paid" } satisfies Partial<Order>` retains the literal. Use `satisfies` or `as const` where needed to retain flags, references or nonempty tuples. Reject a widened status or group reference at the consuming call.
- Infer from the alternatives visible in the return type. A function exposing both complete projections yields the union even if called with one literal. Reject extra keys in any branch, flags widened to `number`, broad annotations and computed keys that erase the selection. A subsequent stage must be valid for every alternative. An optional field declared on a branch remains available there.
- A pipeline branch inherits the captured stages and session. Extending one branch leaves the source and sibling branches unchanged. Check a reused condition against the row at its point of use. A minimum on `total` works only after that field exists.
- Offer current fields wherever the editor has a row context. Flag the offending key or value when possible, otherwise the argument that consumes it. Identify the invalid field, missing condition or widened value. A standalone object acquires context when annotated or used.

## Testing Decisions

### Test the installed package as a consumer

Use one primary test boundary, the public API installed from an npm tarball. Exercise collection definitions, schema binding, bound collection operations, validation, mapping and aggregation from application code. A good test pairs a developer's call with its exact inferred type or diagnostic and, where applicable, observable driver activity, stored data, returned data or failure. Keep tests independent of internal helpers and type machinery.

The declaration, query and pipeline prototypes supply examples and editor comparisons. The earlier driver checks supply BSON and write concern cases. The repository has no package test suite yet. Stand-in types and simulated results cannot establish release readiness. Every agreed example, including the [acceptance checklist](issues/14-acceptance.md), is a release check. Record the call, expectation and actual outcome. Any missing or failed check or unresolved editor regression blocks release.

Build one tarball. Verify its Node engine and driver peer ranges against the installation contract. Record its identity, exact component versions, results for each combination and editor review. Install the same bytes in two isolated ESM applications outside the repository. Use only public imports from `mongoshape` and the application's `mongodb`.

- **Existing shop.** Start with a reproducible driver application. Run its direct calls, add only the tarball and rerun them alongside typed calls. Verify one shared driver with the original version unchanged. Run the full suites and the adoption scenarios here.
- **Fresh application.** Install the tarball and driver 8 together. Repeat import, BSON and paid-order checks for every driver 8 combination, including the minimum run.
- **Both applications.** Compile at ES2022 with the required settings, matching Node types and `skipLibCheck: false`. Check the types and round trips of the application's `ObjectId`, `Decimal128`, `Binary` and `UUID` without installing BSON separately. Compile the paid-order example, reject a discarded field and run the successful example on Node.

| Coverage | Combinations | Evidence |
| --- | --- | --- |
| 16 compiler combinations | TypeScript 5.9, 6.0, 7.0, 7.1 × NodeNext/NodeNext, ESNext/bundler × driver 7, 8 | Full type suite. Run the emitted paid-order example on a supported Node and server pair. |
| 18 database combinations | Node 22, 24, 26 × driver 7, 8 × Server 8.0, 8.3, 9.0 | Full runtime suite on real replica sets. Compile with a supported configuration. |
| 2 additional minimum runs | Node 22.24.0, TypeScript 5.9 and Server 8.0 with driver 7.6.0 and then 8.0.0 | End-to-end install, compilation, BSON and paid orders. Use the earliest supported stable compiler and server patches. |

Use the latest supported patch of each line for the two matrices. A run can cover both a compiler and database combination if it executes both sets of checks.

### Type and editor checks

- Assert exact keys, literals, optionality, nullability and complete unions. Check array elements and `for await` variables independently. Reject unchecked `rows[0].total`. Reject `any` in results, rows, fields, nested fields and elements. Deliberately substituting `any` for `total` or `shipping.postalCode` must fail the assertions.
- Pair every narrow result with an invalid access and every invalid call with a valid counterpart. Require the diagnostic at the marked key, value or consuming argument. Unrelated errors cannot satisfy the case. Exercise invalid runtime inputs independently via JavaScript or keys hidden by annotations.
- Reject an unvalidated `unknown` insert, `amount: "45"`, explicit `shipping: undefined` and a status default of `"pending"`. Exercise inline, saved and function-returned inputs. Include `statuz` alongside a valid key, a widened group reference, a threshold before and after grouping and a sort by `total` when one projection alternative omits it.
- Reproduce the prototype regressions. Reject a saved projection with an extra key, a computed or broadly annotated projection that loses selection information and an AND whose only address condition can disappear. Test both branches of a runtime projection and reject a row valid only for the unchosen branch.
- Automate completions and diagnostic locations on all four compiler lines. On 5.9 and 7.1 also review responsiveness and clarity by hand for inline, saved and returned calls. Check available fields after grouping, renaming and copying an address. Exact messages, codes and fixed latency limits are outside the guarantee.

### Existing shop acceptance scenario

Seed the following orders through the driver with distinct ObjectIds and stored field names. The table shows application names. Read each ID under separate bindings for the two shipping definitions.

| Customer | Status | Amount | Shipping | Optional, nullable with default null | Required, nullable |
| --- | --- | --- | --- | --- | --- |
| `"c2"` | `"open"` | `45` | Missing | Key absent | Fails at `shipping` |
| `"c3"` | `"open"` | `30` | Postal code `"10558"` | Address | Address |
| `"c1"` | `"paid"` | `65` | Null | Null | Null |
| `"c1"` | `"open"` | `"45"` | Null | Fails at `amount` | Fails at `amount` |

1. Under both definitions, project customer IDs without the order ID. Expect four rows including two for `"c1"`. Distinct customer IDs give three strings. Distinct postal codes give only `"10558"`. A postal-code-only inclusion omits a missing or null parent. Check key presence explicitly. On new inserts both definitions write null when shipping is omitted.
2. After independent payment confirmation, use `updateOne` on the last ID with `$set: { status: "paid" }`. Expect one match and one modification. Verify directly that the amount remains `"45"`. Customer-only selection succeeds. Full and amount-only reads reject at `amount` with expected `number` and actual `string`. No automatic repair or driver fallback occurs.
3. Group the two paid orders for `"c1"`. Expect total `65` and count `2` through typed and direct operations. The string contributes nothing to the sum. The threshold returns no rows and causes no validation error. Check this alongside the all-numeric example below.

### Paid-order report acceptance scenario

In a separate collection seed two paid orders for `"c1"` worth 65 and 45, a paid order for `"c2"` worth 65 and an open order for `"c2"` worth 45. Observe the commands, including the mapped group reference, and the final rows for all six stages and repeated stages.

| Exercise | Expected evidence |
| --- | --- |
| Consume `qualifying`, `ranked` and `totals`, then reverse the order and swap array and async consumption | Qualifying returns only `{ _id: "c1", total: 110 }`. Ranked returns `"c1"` with 110 then `"c2"` with 65 under the renamed key. The source retains both original groups. Every execution gets its own cursor and the original explicit session. |
| Skip one between ranking and limiting, then sort by the renamed key | Only `"c2"` remains. The later sort uses literal `customerId`. |
| Group qualifying customers again and repeat with empty input | `{ _id: null, sum: 110, customers: 1 }`, then no groups. |
| Remove a required customer ID in a separate fixture | Returning the null key fails at `_id`. Discarding it avoids the check. A missing or null address grouped by postal code legitimately returns a null key. |
| Vary numeric representation | A small integer total is a number. A BSON integer total of `9007199254740993` returned as `Long` fails at `total`. Accept a valid Decimal128 sum, reject a nullable decimal path and reject a returned numeric zero for a decimal sum. |
| Copy an address and its leaf | A copied null address stays null and the copied postal code is absent. A later `destination.postalCode` targets `destination.postal_code`. Reject an alias colliding with a surviving stored name. |

### Driver observations and failure cases

Use isolated collections. Compare unsorted results by contents and specify a unique tie-breaker when position matters. Observe driver method calls, commands, sessions, default invocations and cursor closure. Require zero driver operation calls for invalid inputs or defaults. Unchanged data alone cannot demonstrate that guarantee. Use controlled failures for hard-to-produce driver responses.

- **Declarations and binding.** Check both ID spellings, invalid or modified root IDs, duplicate sibling stored names, invalid schema entries and duplicate stored collections before I/O. Verify independent bindings to two databases. With `useBigInt64` enabled, read the same BSON integer directly, through MongoShape and directly again. Expect `45n`, `45` and `45n`.
- **Inserts.** Exercise all omission and null cases, supplied and fresh IDs, immutable inputs, independent mutable defaults, recursive factory counts and skipped children. An invalid supplied value anywhere in a batch, including a hidden extra field, explicit `undefined` or a sparse array, prevents every default and write. An invalid factory result fails in the default phase before writing. Assert the failing input index and, on success, IDs in input order.
- **Mapping.** Compare a typed lookup by `customerId` projecting that field and `shipping.postalCode` with a direct lookup by `customer_id` projecting it and `shipping_address.postal_code`. Exclude `id` and `_id` respectively. Verify mapped inserts and full reads, rejection of mixed spellings and the separate `legacy_id` mapping with distinct values. Extra output fields disappear recursively from returned documents and remain in storage.
- **Operations.** Exercise every supported read, write, operator, no-match result and rejection above. With three open orders per case, both literal and dynamically empty filters let `updateMany` mark all three paid, matching and modifying three with IDs preserved. On a fresh copy each `deleteMany` returns three and leaves none. Both filters fail single-document writes and cannot authorize a guarded nested change.
- **Nested changes.** Accept returned parent conditions outside OR, including within AND. Reject every insufficient condition described above. Check zero matches for missing and null addresses. Inspect the valid command for `shipping_address` and verify only `shipping_address.postal_code` changed.
- **Arrays.** Declare `tags: array(string().nullable()).nullable().optional()`. Verify that `$exists: false` selects only the missing key, `$isNull: true` only a null array and `$contains: null` only `[null]` among these fixtures. An empty array matches none. Verify whole-array writes and rejection of element paths.
- **Execution and errors.** Mutate original filters, projections and stage arguments after construction. Consume, insert a matching order and consume again. Expect the captured selection with the new match visible on a fresh cursor. Check closure on exhaustion, early exit with unread batches, validation failure and driver failure. Distinguish synchronous construction errors from rejected promises and driver failures.
- **Invalid results.** Order two valid rows before a malformed third. The array rejects and iteration delivers exactly two. Both errors identify the same operation, result phase, `rowIndex: 2`, path, reason, expected type and actual kind or absence. A numeric postal code reports `shipping.postalCode` and `shipping_address.postal_code`. Check array indices, absence of `storedPath` for unknown or unchanged paths and absence of raw values.
- **Transactions and acknowledgement.** Perform a typed payment update and a direct audit insert sequentially in one session. Verify both persist on commit and neither on abort. Check inherited `w: 0` before defaults, continued reads, an acknowledged database override, an explicitly acknowledged transaction and an injected unacknowledged result.
- **Partial writes.** Outside a transaction, trigger a duplicate key on the second of three valid ordered inputs. Preserve the driver's original `MongoBulkWriteError`, code `11000`, index `1` and inserted count `1`. Verify only the first new order persisted. Compare with preparation failure where none were sent.

## Out of Scope

- Implementing or publishing the npm package during this planning effort.
- Migrations, backfills, a CLI, lifecycle hooks, a full Mongoose replacement, a separate request-body validator or a validation opt-out.
- CommonJS and other runtime guarantees, an install script, custom version or compiler-setting checks, a connection-string helper, automatic transactions and retry policies.
- A filter helper, chained read projections, arbitrary driver options, whole-document replacements, upserts, mixed bulk writes and writes returning documents.
- Whole-object comparisons, regular expressions, arbitrary expressions, array indexing, compound conditions on a single element, element-level writes and distinct values from arrays or embedded documents.
- Raw stages, stage arrays as a typed API, compound or computed group keys, grouping on arrays or objects, averages, standalone count stages, calculated projections and other unlisted operators.
- Proving the validity of all source documents from a projection, partial update or aggregation result.

## Further Notes

The shop can handle a failed detail read explicitly, limit reads to orders known to satisfy the definition or use the driver and validate a legacy format itself. An ID or a shipping presence filter alone offers no assurance about the amount. Before depending on unrestricted full reads, verify existing orders and ensure every writer preserves the definition. Require shipping only once all orders have a valid address or null and writers preserve the key.

The [planning map](map.md) links all 17 resolved decisions. The [driver](issues/02-driver-types.md), [Drizzle and Mongoose](issues/03-inference-patterns.md) and [aggregation](issues/04-aggregation-semantics.md) research explain the motivation for operation-specific inference. The selected [collection](issues/08-collection-definition.md), [query](issues/11-query-api.md) and [pipeline](issues/13-pipeline-api.md) prototypes record the call-site choices. The [reuse checks](issues/15-query-reuse.md) identify regressions to keep in the release suite.
