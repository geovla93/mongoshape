# Which read and write operations belong in the first release?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 06
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which operations and operators must be covered to create an order, read a projected subset, find orders by nested fields, change an amount or status and remove an order?

Set the limits for comparisons, arrays, nested paths, inclusion and exclusion projections, sorting, updates, replacements and upserts. Define the expected result when a read finds nothing or a write affects no documents. Distinguish what must be typed from what can be deferred.

How can a caller distinguish a missing address from a stored `null`? Consider filtering, projecting and updating `shipping.postalCode` when the parent is absent or null. Decide whether to support explicit removal of optional fields and how any upsert would satisfy required fields and insert defaults.

## Depends on

- [How do insert and read documents differ?](06-document-shapes.md)

## Answer

Support four reads and six writes. The names below identify operations. [How should a typed query or write read at the call site?](11-query-api.md) will settle the syntax.

### Results

| Operation | Successful result | No matches |
| --- | --- | --- |
| `findOne` | One validated full or projected document | `null` |
| `find` | Validated full or projected documents | No rows |
| `countDocuments` | Number of matching documents | `0` |
| `distinct` | Array of unique values from a scalar field path | `[]` |
| `insertOne` | Inserted `ObjectId` | No filter |
| `insertMany` | Inserted `ObjectId` values in input order | No filter |
| `updateOne`, `updateMany` | Matched and modified counts | Both zero |
| `deleteOne`, `deleteMany` | Deleted count | Zero |

An order already marked paid can match an update to `"paid"` and give one match with zero modifications. A write affecting no documents succeeds. [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md) will settle how callers consume multiple rows.

Apply [What must type safety guarantee?](01-type-safety.md) and [When should the library validate data?](07-runtime-validation.md) throughout. Reject unsupported operators, paths and values in TypeScript when visible and always before sending the operation. Validate the selected output without coercion. A filter on `status: "paid"` does not narrow the returned status beyond `"open" | "paid"`.

### Filters

Use the same filter rules for reads, updates and deletes. Combine conditions with AND or OR, including nested groups. Reject empty groups. Follow declared field paths through embedded documents. Stop at arrays. Reserve comparisons to `null` for nullable fields.

| Target | Supported conditions |
| --- | --- |
| Any declared path | Present or missing. A present key may hold `null`. |
| Embedded document | A present, non-null parent condition, including for an optional address. |
| Scalar field | Equal, unequal, in or not in a list. Check each list member against the field's non-null value type. |
| Number, Decimal128, date or string, including literal string choices | Also less than, less than or equal, greater than and greater than or equal. Use the field's value type. |
| Nullable scalar or embedded document | Equality to `null` matches stored null or missing. Inequality to `null` requires a present, non-null value. Provide a separate stored-null test. |
| Array | Test for a scalar element of the declared type. Allow containment of `null` only for nullable elements. Test a nullable array itself for stored null independently. |

For example, a missing `tags` key, `tags: null`, `tags: []` and `tags: [null]` are four different cases. Only the last contains a null element. MongoDB's [query type test](https://www.mongodb.com/docs/manual/reference/operator/query/type/#arrays) can inspect elements, so testing the array itself must distinguish the [field's own type](https://www.mongodb.com/docs/manual/reference/operator/aggregation/type/#behavior). Keep [MongoDB's null and missing semantics](https://www.mongodb.com/docs/manual/tutorial/query-for-null-fields/) for scalar and embedded field comparisons.

### Projections, sorting and distinct values

- Support inclusion or exclusion on `findOne` and `find`. Include the root ID by default and allow explicitly excluding it. Only the ID may differ from the projection mode. Reject overlapping paths such as `shipping` and `shipping.postalCode` together. Select or exclude an entire array.
- Infer the fields that survive. With the ID excluded, selecting only `customerId` gives `{ customerId: string }`. Reading `amount` fails to compile. Preserve finite projection alternatives and check the branch actually selected.
- Sort both reads by one or more scalar paths, ascending or descending in caller order, including fields omitted from the result. For example, return customer IDs ordered by descending amount and then by ID. Add no automatic tie-breaker. Only `find` accepts a nonnegative integer skip and positive integer limit.
- `countDocuments` and `distinct` use the filter independently of paging. For `distinct`, skip missing paths and retain an explicit null only at a nullable leaf. Validate every returned value and reject the entire result on an invalid value. A missing key never adds `undefined` to the array. Defer array and embedded document targets.

### An address that may be missing or null

Use the adoption example `shipping?: { postalCode: string } | null`. The table shows inclusion projections with the ID excluded.

| Order shown with application names | Test on `shipping` | Select `shipping` | Select only `shipping.postalCode` | Change the postal code with the parent condition |
| --- | --- | --- | --- | --- |
| Key missing | Missing | `{}` | `{}` | Zero matches |
| `shipping: null` | Present and stored null | `{ shipping: null }` | `{}` | Zero matches |
| `shipping: { postalCode: "10558" }` | Present and non-null | `{ shipping: { postalCode: "10558" } }` | `{ shipping: { postalCode: "10558" } }` | Eligible for the change |

Testing `shipping.postalCode` for presence or equality to `"10558"` matches only the last row. To tell the first two apart, test or select `shipping` itself. A [nested inclusion](https://github.com/mongodb/mongo/blob/r8.0.0/src/mongo/db/exec/inclusion_projection_executor_test.cpp#L562-L600) gives `{ shipping?: { postalCode: string } }` even when the parent is required but nullable. If the returned address is an object, the selected required postal code must be present and valid. A [nested exclusion](https://github.com/mongodb/mongo/blob/r8.0.0/src/mongo/db/exec/exclusion_projection_executor_test.cpp) leaves a null parent intact.

In [How should developers declare a collection?](08-collection-definition.md), the address is required and nullable. Selecting the whole address rejects a missing key. For either definition, `distinct` on `shipping.postalCode` infers `string[]` and returns `["10558"]` across the three examples. See MongoDB's [distinct operation](https://www.mongodb.com/docs/manual/reference/method/db.collection.distinct/) and [field extraction](https://github.com/mongodb/mongo/blob/r8.0.0/src/mongo/db/bson/dotted_path_support.cpp#L53-L129).

### Write scope and partial updates

- Empty read filters are valid. Updates and deletes require a filter argument. `updateOne` and `deleteOne` require a nonempty filter. When multiple orders match, a single-document write may affect any one of them.
- For `updateMany` and `deleteMany`, `{}` matches every document, including when a filter becomes empty at runtime. There is no separate marker for all documents. Nested changes still require the parent conditions below.
- For a nested change, the same write's filter must explicitly require **each optional or nullable parent** to be present and non-null outside any OR. A presence check alone permits null. A condition inside an OR cannot satisfy the rule, even if repeated in every branch. Reject a missing condition at compile time when visible and always before calling the driver. Do not fetch the order first.
- For example, to change one order's `shipping.postalCode` to `"10558"`, combine its ID and the address condition with AND. Using OR could match an order without an address. A numeric postal code fails even with the correct filter. To create an address, set the complete `shipping` value. An unguarded [dotted set](https://www.mongodb.com/docs/manual/reference/operator/update/set/#behavior) could otherwise create a partial address missing required siblings.
- `$set` accepts a field's stored value, including complete embedded documents or whole arrays. Allow `null` only for nullable fields. `$unset` removes only optional fields. The adoption example allows removing `shipping`. The required nullable example allows setting it to `null` and rejects removal.
- `$inc` takes a `number` for a number field or a `Decimal128` for a Decimal128 field. Require a non-nullable, required field. [MongoDB can create a missing counter or fail on a null value](https://www.mongodb.com/docs/manual/reference/operator/update/inc/#behavior). The check is against the definition and supplied change. It cannot certify existing data.
- Reject empty changes, multiple changes to the same path, ancestor and descendant conflicts, changes to the root ID and explicit `undefined`. Omitted fields keep their values. Updates never apply insert defaults.

### Acknowledgement and failures

Require acknowledged writes. For `insertMany`, require a nonempty ordered batch. Validate all supplied inputs, prepare defaults and IDs, and check every prepared document before sending any of them. A bad input or default prevents the whole batch from reaching the driver. Preserve caller input and the index of a failing row.

Surface driver errors separately. An [ordered insert](https://www.mongodb.com/docs/manual/reference/method/db.collection.insertmany/#execution-of-operations) stops on a write error. Earlier writes may already have succeeded. [Multi-document updates](https://www.mongodb.com/docs/manual/reference/method/db.collection.updatemany/#behavior) can also partially succeed. MongoShape does not start a transaction automatically.

### Deferred to the driver

Defer whole-document replacement, upserts, mixed bulk writes and writes that return a document. Changing only `status` cannot supply a new order's required `customerId` and `amount`. There is no typed upsert path that applies insert defaults in this release.

Also defer whole-object comparisons, regular expressions, arbitrary expressions, array indexing, matching several conditions on one element, element-level writes and operators outside the sets above.

## Comments

**First round** — The developer added `distinct` alongside finding one order, listing orders and counting matches. Include single and multi-document inserts, updates and deletes. Return IDs or counts. Zero matches is a successful result. Defer whole-document replacements, upserts, mixed bulk writes and writes that return a document.

Support comparisons, membership, existence, AND and OR on declared paths. Allow inclusion and exclusion projections, nested selections, sorting by fields outside the projection, skip and limit. Include the ID by default with an explicit opt-out. Support setting values, removing optional fields and incrementing numbers. Reject overlapping changes. Select or replace whole arrays and test scalar membership. Defer regular expressions, arbitrary expressions, array indexing, matching several conditions on one array element and element-level writes.

**Resolved** — The developer confirmed the read and write rules, including scalar `distinct` results, the difference between selecting an address and selecting its postal code, explicit parent conditions for nested changes, separate null tests for arrays and elements, and explicit intent for collection-wide writes. Checked MongoDB documentation and 8.0 server source. No live database tests were run.

**Amended during [How should a typed query or write read at the call site?](11-query-api.md)** — The developer chose `{}` for collection-wide writes. An accidentally empty multi-document filter has the same effect. Single-document updates and deletes still require a nonempty filter.
