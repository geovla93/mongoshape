# Which read and write operations belong in the first release?

Status: open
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

## Comments
