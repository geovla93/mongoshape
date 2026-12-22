# How can an application adopt MongoShape while older orders lack declared fields?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 06, 07, 09, 10
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

What can an application safely use in the first release while older orders omit `shipping` and newer orders contain an address or explicit `null`?

Follow one application that needs to list customer IDs, change payment status and show a complete order. Compare an optional nullable address with an explicit insert default of `null` against a required nullable address. Then consider an older `amount: "45"`, which optionality cannot fix.

Decide which operations the application can use across both generations, when it must restrict the documents it accesses or use the driver directly, and what must be true before it can rely on full reads.

Keep the agreed read types and insert defaults intact. Identify what the adoption example must demonstrate without designing a migration tool.

## Depends on

- [How do insert and read documents differ?](06-document-shapes.md)
- [When should the library validate data?](07-runtime-validation.md)
- [Which read and write operations belong in the first release?](09-operation-coverage.md)
- [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md)

## Comments
