# How should applications use the MongoDB driver alongside the library?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 02, 05
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

How does an application bind definitions to a database, execute operations and use driver functionality beyond the typed surface?

Consider an application that owns its client and session, another that starts from a connection string, and a query that needs a driver-only option. Decide who controls the connection lifetime, when a result is materialized or streamed, and what type guarantees survive a handoff to the driver.

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [Where do the MongoDB driver's types stop?](02-driver-types.md)
- [Which environments must the npm package support?](05-compatibility.md)

## Comments
