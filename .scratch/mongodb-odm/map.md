# Plan the first release of a type-safe MongoDB ODM

Label: wayfinder:map

## Destination

An implementation-ready specification for the first npm release of a MongoDB library for TypeScript. It must show what developers write, what TypeScript infers or rejects, and what happens when actual data disagrees with the types.

## Notes

- The working name is **MongoShape**. Use `mongoshape` in npm install commands and TypeScript imports.
- Developers work with collections and plain documents. One collection definition drives inference for inserts, reads, filters, projections and updates. Take inspiration from Drizzle and evaluate the experience against Mongoose.
- Include runtime validation, integration with the MongoDB driver and the experience of installing and using the package.
- Use paid orders as the running example. Filter to paid orders, group by customer, compute a total and use that total in a later stage. A reference to a discarded order field must fail to compile. Show the final inferred result without asking the caller to supply it.
- Treat examples as acceptance scenarios. Syntax and supported operators are open until their tickets settle them.
- Use [the glossary](../../GLOSSARY.md) and [the local tracker](../../docs/agents/issue-tracker.md). Follow Wayfinder and the skill for the ticket type. For conversations use grilling and domain-modeling together.
- This map is for planning. When the decisions are complete, they should be sufficient to write the release spec in `spec.md` without further design work.

## Decisions so far

- [Where do the MongoDB driver's types stop?](issues/02-driver-types.md) — The driver checks declared fields but leaves projection and pipeline result types to the caller.
- [How do Drizzle and Mongoose infer different operation types?](issues/03-inference-patterns.md) — Drizzle infers separate insert and read shapes. In Mongoose, the way a projection is expressed affects inference.
- [What does MongoDB return for paid orders grouped by customer?](issues/04-aggregation-semantics.md) — Grouping leaves only the customer key and total. A valid total can conceal malformed inputs.
- [What must type safety guarantee?](issues/01-type-safety.md) — Check visible inputs, infer each result including finite alternatives, and distinguish validated output from assumptions about stored data.
- [Which environments must the npm package support?](issues/05-compatibility.md) — Target Node.js ESM applications, share the application's driver and require strict TypeScript with exact optional properties and checked indexed access.
- [How do insert and read documents differ?](issues/06-document-shapes.md) — Insert defaults fill omitted values on creation. Optional fields allow missing keys and nullable fields allow `null`, independently.
- [When should the library validate data?](issues/07-runtime-validation.md) — Always check typed inputs and returned documents without coercion. Reject extra input fields, omit extra output fields and report the first failure.
- [How should developers declare a collection?](issues/08-collection-definition.md) — Use named constructors, optional stored names and chained modifiers. Explicitly declare the root ObjectId and infer insert and full read types from the field map.

## Fog

### Not yet specified

- Any additional compatibility or adoption constraints that emerge when the proposed API is tried inside an existing TypeScript application.

## Out of scope

- Implementing or publishing the package during this planning effort.
- Migrations, a command-line tool and model lifecycle hooks. The first release focuses on application data access.
- Designing a full Mongoose replacement with model instances or covering every aggregation operator. The target is plain documents and a small typed pipeline.
