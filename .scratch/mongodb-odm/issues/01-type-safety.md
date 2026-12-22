# What must type safety guarantee?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by:
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

For an order with a customer ID, a payment status, a numeric amount and an optional nested shipping address, which mistakes must fail at compile time, which require a runtime check, and which depend on a documented assumption?

Use these cases to draw the line.

- A filter contains `statuz`. Does it matter if it was assigned to a variable first?
- An insert supplies `amount: "45"`, or an update sets `shipping.postalCode` to a number when the definition expects a string.
- A projection requests just `customerId`. What happens if the caller reads `amount`, or if the selected field only becomes known at runtime?
- A stored order predates the definition and has a string amount. What can callers trust after a read or a grouped sum?

What type should callers get when the library cannot prove the result? Identify what must work without casts, manual result types or duplicate interfaces.

## Answer

For supported operations, infer inputs and results from one collection definition and the operation itself. Valid inserts, reads, filters, projections, updates and the complete paid-order pipeline must work without casts, duplicate interfaces or caller-supplied result types.

### What TypeScript must reject

- Check every field and value visible in the input type, whether supplied inline or through a variable. Reject `{ customerId: "c1", statuz: "paid" }` even though one key is valid.
- Reject an insert with `amount: "45"` and an update setting `shipping.postalCode` to `42`. Optional shipping does not change the postal code's type.
- Require the caller to narrow or validate an arbitrary field name or an `unknown` value before typed use. Check the value against the selected field. A type annotation can hide an extra key, and `any` or an assertion can bypass checks. TypeScript cannot guarantee facts the caller has erased.

### What callers can access

The examples below describe individual returned documents. Both projections explicitly exclude `_id`.

| Operation | Inferred result and permitted access |
| --- | --- |
| Select only `customerId` | Infer `{ customerId: string }`. Reading `row.amount` fails to compile. |
| Select exactly one of `customerId` or `amount` at runtime | Infer `{ customerId: string } \| { amount: number }`. Narrow with `"amount" in row` before using `row.amount`. Neither branch exposes `status`. |
| Match paid orders, group by customer into `_id`, sum `amount` into `total`, then filter on `total` | Infer the group key and computed total through the final stage. Only `_id` and `total` survive grouping. References to `status`, `customerId` or `amount` after grouping fail to compile. |

Preserve known fields and use unions for known alternatives. If an allowed operation produces an opaque value, give that value type `unknown`. Use `unknown` for the whole row only when its shape is opaque. Never silently fall back to `any` or the full document. [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md) will settle the group key and total types under the supported BSON and driver settings.

### What requires runtime evidence

An application reading directly through the driver without validation assumes stored documents match the collection definition. A validated read checks the shape the operation returns. It must detect a stored `amount: "45"` before returning that field as a number. A projection omitting `amount` makes no claim about it.

A validated group guarantees the returned shape only. For two paid orders with amounts `65` and `"45"`, MongoDB can return `65` and the customer can disappear under `total >= 100`. A valid total cannot establish that every source amount counted. Document the dependence on valid inputs. See [What does MongoDB return for paid orders grouped by customer?](04-aggregation-semantics.md).

For the validation rules and failure handling, see [When should the library validate data?](07-runtime-validation.md).

## Comments

**Resolved** — The developer confirmed the compile-time checks and stored-data assumptions, then confirmed how to handle runtime inputs, finite projection choices and unknown results.
