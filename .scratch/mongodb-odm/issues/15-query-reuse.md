# Which forms of query reuse must preserve inference?

Status: open
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 11, 13
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Beyond a filter stored in a variable, which ways of sharing filters, projections and pipeline fragments must the first release support?

Use the query and pipeline prototypes to compare a function returning a paid-order filter, a helper selecting one of two fields and a reusable condition on `total` applied before or after grouping. Where can ordinary functions preserve the checks, and where would developers need a library helper or an explicit rejection?

For each form, consider what the editor can infer, where it reports a mistake and whether precision makes completion slow or the diagnostic hard to understand. Keep the agreed guarantees for every supported form.

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [How should a typed query or write read at the call site?](11-query-api.md)
- [How should a pipeline expose fields after each stage?](13-pipeline-api.md)

## Comments
