# How should a typed query or write read at the call site?

Status: open
Type: prototype
Label: wayfinder:prototype
Blocked by: 08, 09, 10
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which interface best communicates what the caller may filter, return and change?

Compare MongoDB-shaped objects with composable expressions on the same supported operations. Include selecting just the customer ID, trying to access an omitted amount, applying an invalid update to a nested field and reusing a condition. Show inferred results and diagnostics at the point where a developer would see them.

If both inline and chained projections are candidates, do they infer the same result for the same selected fields?

## Depends on

- [How should developers declare a collection?](08-collection-definition.md)
- [Which read and write operations belong in the first release?](09-operation-coverage.md)
- [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md)

## Comments
