# What evidence will demonstrate the first release's guarantees?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 07, 11, 13
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which examples and checks must the spec require before a release can claim type safety?

Pair successful TypeScript calls and exact inferred results with expected compile errors and observable MongoDB outcomes. Include a document that violates the definition, a partial read and the paid-order pipeline. Decide which compiler, driver and server combinations must pass and how to detect a regression that silently permits arbitrary values.

## Depends on

- [When should the library validate data?](07-runtime-validation.md)
- [How should a typed query or write read at the call site?](11-query-api.md)
- [How should a pipeline expose fields after each stage?](13-pipeline-api.md)

## Comments
