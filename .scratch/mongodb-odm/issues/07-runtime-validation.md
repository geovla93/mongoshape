# When should the library validate data?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 04, 06
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which boundaries should validate by default, what can an application opt into or out of, and what should it see on failure?

Compare a new order from an untrusted request, a partial update, an old order whose amount is a string, a projection that omits a required field and a grouped result. Decide which shape to check in each case, how to handle unexpected fields and whether conversion is ever implicit.

When should a write check supplied values and the results of insert defaults? Test an explicit `shipping: undefined` before driver serialization, a sparse array and a default function returning an invalid value. Compare a missing `shipping` key under required nullable and optional definitions.

For the mixed numeric and string amounts in the paid-order example, how should the API communicate the limits of validating a grouped result? For a projection chosen at runtime, how should validation check the fields actually selected?

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [What does MongoDB return for paid orders grouped by customer?](04-aggregation-semantics.md)
- [How do insert and read documents differ?](06-document-shapes.md)

## Answer

MongoShape always validates typed operation inputs before calling the driver and checks every returned document before exposing it to the caller. There is no opt-out. Applications can use the driver directly outside these guarantees.

Reject undeclared input fields, including nested fields and extra keys hidden from TypeScript. Check paths, operators and values against the shape available at that point in the operation. For example, reject a filter containing `statuz` and a pipeline stage referring to `status` after grouping has discarded it. Never coerce values. A string such as `"45"` cannot satisfy a numeric field.

### From request body to insert

The application validates or narrows an `unknown` request body before passing it to a typed insert. MongoShape provides no separate request-body check. An inferred type alone cannot validate a value. See [How should developers declare a collection?](08-collection-definition.md).

An insert still validates its typed input, even if the application has already checked it. Follow [How do insert and read documents differ?](06-document-shapes.md) in this order.

1. Check all supplied fields and check which keys may be missing. Reject explicit `shipping: undefined`, sparse arrays and `undefined` elements before running defaults or letting driver serialization change the values.
2. Prepare a fresh document. Generate a missing ID and apply insert defaults recursively, once per omission. Check each default against its field's insert type. A function returning `"45"` for a number fails here.
3. Check the complete prepared document against the stored shape before sending it. The example now has an `ObjectId`, `status: "open"` and `shipping: null`. A failure in any step prevents the write.

### Partial updates

Check the filter and the proposed changes without fetching the stored document. Changing `status` to `"paid"` can succeed on an older order with `amount: "45"`. Setting `shipping.postalCode` to a number fails. Replacing the whole address requires its complete stored shape. Updates never apply insert defaults.

If a write returns a document, check it separately. A failure in the result phase can occur after the write succeeded. It gives the caller no assurance that the write was rolled back.

### Returned documents

Check the shape chosen for this execution. Omit extra fields from the returned data, including inside embedded documents, without modifying stored data. Never fill missing fields on reads.

| Case | Expected outcome |
| --- | --- |
| Full read of an order with `amount: "45"` | Fail at `amount`. Selecting just `customerId` can still succeed. |
| Missing `shipping`, declared required and nullable | Omission on insert produces `null`. A full read of an older document missing the key fails. |
| Missing `shipping`, declared optional | Accept absence on a full read. On insert the key stays absent unless it has an explicit default. |
| Projection chooses either `amount` or `customerId`, excluding `_id` | If the caller chose `amount`, a row containing only `customerId` fails. The other branch of the inferred union cannot satisfy this execution. Fields excluded by the projection may be absent even when required on a full read. |
| Paid orders grouped by customer | Check the group's `_id` and `total` against the final stage's shape. The group key follows its expression, independent of the order's `ObjectId`. |

Describe aggregation validation as a check of the returned groups only. In the API example, show how amounts `65` and `"45"` can produce a valid total of `65` because the sum ignores the string. The condition `total >= 100` then removes that customer. Neither the numeric total nor an empty result causes a validation error. Applications relying on the sum need valid source amounts. See [What does MongoDB return for paid orders grouped by customer?](04-aggregation-semantics.md).

### Failures

Throw or reject with a distinct MongoShape validation error at the first problem. Include the operation, phase (input, default or result), field path with array indices, reason, expected type and actual kind or absence. Include the row index when applicable. Omit raw values. Keep driver errors distinguishable.

For example, a full read encountering a string amount in the third document reports the result phase, the row index and the path `amount`, with expected type `number` and actual kind `string`. Reject the entire array result. If streaming is supported, stop with the error before yielding the third document. The first two stay delivered. Never skip an invalid row.

## Comments

**First round** — The developer chose mandatory validation for all typed operation inputs and returned documents, including projections and aggregation results. MongoShape offers no opt-out. Check paths, operators and values before calling the driver, including extra keys hidden from TypeScript.

Reject undeclared fields on writes and omit them from returned documents, including within embedded documents. Leave the stored data untouched on reads. Never convert values implicitly. A selected `amount: "45"` raises a distinct, structured validation error. Keep driver errors distinguishable and never silently skip an invalid row.

**Resolved** — The developer confirmed the separate insert input check, order of validation and defaults, partial update boundary, result checks and first-error behavior for arrays and streams.

**Amended during [How should developers declare a collection?](08-collection-definition.md)** — The developer moved validation of unknown request bodies to the application. This supersedes the separate insert input check. Mandatory validation within each typed operation remains in place.
