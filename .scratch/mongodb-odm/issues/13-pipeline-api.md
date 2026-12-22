# How should a pipeline expose fields after each stage?

Status: open
Type: prototype
Label: wayfinder:prototype
Blocked by: 08, 10, 12, 17
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which TypeScript interface lets a developer discover each stage's available fields and infer the final result without annotations?

Compare a staged builder with an alternative using the same paid-order pipeline. After grouping, show completion for the total, rejection of the old status field, and the final inferred result. Try extracting part of the pipeline and check where an error appears.

## Depends on

- [How should developers declare a collection?](08-collection-definition.md)
- [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md)
- [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md)
- [How should field name mapping work across operations?](17-field-name-mapping.md)

## Comments
