# How should developers declare a collection?

Status: open
Type: prototype
Label: wayfinder:prototype
Blocked by: 03, 05, 06, 07
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which declaration makes the agreed insert, read and validation rules easiest to express and understand?

Compare small TypeScript examples for the same orders collection. Show inferred types, editor feedback on an invalid declaration, reuse of a nested address and how runtime checks relate to the definition. Ask the developer to judge the trade-offs before choosing a public API.

## Depends on

- [How do Drizzle and Mongoose infer different operation types?](03-inference-patterns.md)
- [Which environments must the npm package support?](05-compatibility.md)
- [How do insert and read documents differ?](06-document-shapes.md)
- [When should the library validate data?](07-runtime-validation.md)

## Comments
