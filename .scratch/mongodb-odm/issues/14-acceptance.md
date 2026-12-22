# What evidence will demonstrate the first release's guarantees?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 05, 07, 11, 13, 15, 16
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which examples and checks must the spec require before a release can claim type safety?

Pair successful TypeScript calls and exact inferred results with expected compile errors and observable MongoDB outcomes. Include a document that violates the definition, a partial read and the paid-order pipeline. How will the checks detect a regression that silently permits arbitrary values?

Show how the [chosen collection declaration](08-collection-definition.md) preserves mapped names through an insert and full read, including the root ID and nested postal code. How will the checks catch conflicting stored names and invalid root IDs before any database operation? Include rejection of an unvalidated `unknown` insert input.

How will the checks show that invalid inputs and defaults never reach the driver, a runtime projection checks the selected branch, and an invalid row produces a structured error without exposing raw values? Contrast this with a valid grouped result that hides a malformed source amount.

Cover both a fresh installation and adoption alongside an existing driver. Which combinations of Node, compiler, module resolution, driver and server will demonstrate the agreed support ranges? Show that each application can import the published package, use its driver's BSON values and run the paid-order example with the required compiler settings.

## Depends on

- [Which environments must the npm package support?](05-compatibility.md)
- [When should the library validate data?](07-runtime-validation.md)
- [How should a typed query or write read at the call site?](11-query-api.md)
- [How should a pipeline expose fields after each stage?](13-pipeline-api.md)
- [Which forms of query reuse must preserve inference?](15-query-reuse.md)
- [How can an application adopt MongoShape while older orders lack declared fields?](16-existing-orders.md)

## Comments
