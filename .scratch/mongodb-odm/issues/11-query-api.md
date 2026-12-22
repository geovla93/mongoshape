# How should a typed query or write read at the call site?

Status: open
Type: prototype
Label: wayfinder:prototype
Blocked by: 01, 08, 09, 10, 17
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which interface best communicates what the caller may filter, return and change?

Compare MongoDB-shaped objects with composable expressions on the same supported operations. Include selecting just the customer ID, trying to access an omitted amount, applying an invalid update to a nested field and reusing a condition. Show inferred results and diagnostics at the point where a developer would see them.

Try a saved filter containing both `customerId` and `statuz`. Show how a caller narrows a runtime field name to `customerId` or `amount`, selects just that field with the order ID excluded and safely uses the result. Include the mapping from `id` to `_id` and `customerId` to `customer_id`. If both inline and chained projections are candidates, do they infer the same result for the same selected fields?

How does the caller recognize and inspect a validation error when a selected `amount` is a string? Show how to distinguish a result failure from an input failure and a driver error. See [When should the library validate data?](07-runtime-validation.md).

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [How should developers declare a collection?](08-collection-definition.md)
- [Which read and write operations belong in the first release?](09-operation-coverage.md)
- [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md)
- [How should field name mapping work across operations?](17-field-name-mapping.md)

## Comments
