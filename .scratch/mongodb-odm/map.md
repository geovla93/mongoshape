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

- [Does the frozen release tarball satisfy the acceptance plan across supported consumers and MongoDB versions?](issues/37-release-verification.md) — All eight acceptance items passed on one tarball with SHA-256 `efc904680ba682852df557ca663c40d397684d297bc236978492550749c4f838`. The same artifact passed 16 compiler/consumer rows, 18 runtime rows and two minimum-version rows. Primary checks, build and 173 tests passed. Issue 14 example evidence is indexed in [release-37-examples.md](release-37-examples.md). Release approval and publication remain separate maintainer decisions.
- [Can an existing shop adopt MongoShape while orders contain missing shipping or malformed amounts?](issues/36-existing-shop.md) — All six acceptance items passed with the driver installation retained. Frozen install, check, build, 172/172 tests and diff check passed against MongoDB Server 8.0.40. Typed and direct reports agreed, while the malformed amount remained visible in source data.
- [Can ranked and qualifying branches consume the same customer totals independently?](issues/35-ranked-branches.md) — All five acceptance items passed. Frozen install, check, build, 169/169 installed-tarball tests and the diff check passed against MongoDB Server 8.0.40. A real early exit after one of 150 groups issued `killCursors` with batches unread.
- [Can pipeline projections rename and copy fields while preserving mapped result types?](issues/34-pipeline-projections.md) — All five acceptance items passed. Frozen install, check, build, 160/160 tests and the diff check passed using the installed package tarball and MongoDB Server 8.0.40. Verification used Node 24.21.0, pnpm 12.10.1, TypeScript 5.9.3 and Vitest 5.1.2.
- [Can groups preserve key and accumulator types while counting and summing?](issues/33-group-keys-and-accumulators.md) — All five acceptance items passed. Frozen install, check, build, 154/154 installed-consumer tests and the diff check passed against MongoDB Server 8.0.40.
- [Can a saved paid-order pipeline report qualifying customer totals?](issues/32-paid-order-totals.md) — All five acceptance items passed. Frozen install, check, build, 151/151 installed-consumer tests and the diff check passed against MongoDB Server 8.0.40.
- [Can deletes target one or many orders and report their acknowledged count?](issues/31-deletes.md) — All four acceptance items passed. Frozen install, check, build, 149/149 installed-consumer tests and the diff check passed against MongoDB Server 8.0.40.
- [Can nested address fields be changed only when their parent exists?](issues/30-guarded-changes.md) — All four acceptance items passed. Frozen install, check, build, 132/132 installed-consumer tests and the diff check passed against MongoDB Server 8.0.40.
- [Can typed updates change selected fields and compose with an audit insert in a transaction?](issues/29-partial-updates.md) — All six acceptance items passed. Frozen install, check, build and 130/130 installed-consumer tests passed against MongoDB Server 8.0.40. A real multi-update unique-key failure left earlier changes applied, while an injected driver error preserved its exact partial result.
- [Can importers submit ordered batches and distinguish preflight failures from partial writes?](issues/28-ordered-inserts.md) — All five acceptance items passed. Frozen install, check, build and 99/99 installed-consumer tests passed against MongoDB Server 8.0.40. A duplicate-key error preserved its partial result, while a controlled post-write network failure demonstrated an unknown outcome without retry or rollback.
- [Can a bound collection count matching orders and list distinct customer IDs and postal codes?](issues/27-count-and-distinct.md) — All four acceptance items passed. Frozen install, check, build and 88/88 installed-consumer tests passed against MongoDB Server 8.0.40.
- [Can reads sort and return a predictable order page?](issues/26-order-pages.md) — All four acceptance items passed. Frozen install, check, build and 83/83 installed-consumer tests passed against MongoDB Server 8.0.40.
- [Can reads select customer and address fields with inferred row types?](issues/25-read-projections.md) — All six acceptance items passed. Frozen install, check, build and 78/78 installed-consumer tests passed against MongoDB Server 8.0.40.
- [Can nested fields and scalar arrays be filtered safely?](issues/24-nested-filters.md) — All five acceptance items passed. Frozen install, check, build and 74/74 installed consumer tests passed against MongoDB Server 8.0.40.
- [Can scalar filters be reused while preserving field and value checks?](issues/23-scalar-filters.md) — All five acceptance items passed. The frozen install, build and diff check passed, with 72 tests passing against MongoDB Server 8.0.40.
- [Can saved find queries be consumed as arrays or async iterables?](issues/22-lazy-find.md) — All five acceptance items passed. The frozen install, build and diff check passed, with all 68 tests passing against MongoDB Server 8.0.17.
- [Can collections store arrays of values and embedded documents?](issues/21-arrays.md) — All four acceptance items passed in the installed consumer. The frozen install, build and diff check passed. All 61 tests passed against MongoDB Server 8.0.17.
- [Can orders reuse addresses and apply insert defaults?](issues/20-addresses-and-defaults.md) — All six acceptance items passed type and runtime checks in an installed consumer. The frozen install, build and diff check passed, with 54 tests passing against MongoDB Server 8.0.17.
- [Can an installed application insert and read scalar values?](issues/19-scalar-inserts.md) — All six scalar insert acceptance scenarios passed in an installed ESM consumer against the local replica set, and all 35 tests passed on MongoDB Server 8.0.17.
- [Can an installed application find its first order by ID?](issues/18-first-order-lookup.md) — The first installed ESM lookup passed strict type checks and real replica set acceptance.

- [Where do the MongoDB driver's types stop?](issues/02-driver-types.md) — The driver checks declared fields but leaves projection and pipeline result types to the caller.
- [How do Drizzle and Mongoose infer different operation types?](issues/03-inference-patterns.md) — Drizzle infers separate insert and read shapes. In Mongoose, the way a projection is expressed affects inference.
- [What does MongoDB return for paid orders grouped by customer?](issues/04-aggregation-semantics.md) — Grouping leaves only the customer key and total. A valid total can conceal malformed inputs.
- [What must type safety guarantee?](issues/01-type-safety.md) — Check visible inputs, infer each result including finite alternatives, and distinguish validated output from assumptions about stored data.
- [Which environments must the npm package support?](issues/05-compatibility.md) — Target Node.js ESM applications, share the application's driver and require strict TypeScript with exact optional properties and checked indexed access.
- [How do insert and read documents differ?](issues/06-document-shapes.md) — Insert defaults fill omitted values on creation. Optional fields allow missing keys and nullable fields allow `null`, independently.
- [When should the library validate data?](issues/07-runtime-validation.md) — Always check typed inputs and returned documents without coercion. Reject extra input fields, omit extra output fields and report the first failure.
- [How should developers declare a collection?](issues/08-collection-definition.md) — Use named constructors, optional stored names and chained modifiers. Explicitly declare the root ObjectId and infer insert and full read types from the field map.
- [Which read and write operations belong in the first release?](issues/09-operation-coverage.md) — Support four reads including scalar `distinct`, plus single and multi-document inserts, updates and deletes. Require explicit conditions for changes under optional or nullable parents.
- [How should applications use the MongoDB driver alongside the library?](issues/10-driver-integration.md) — Bind the whole schema to an application-owned `Db`. Pass sessions per operation, consume lazy reads as arrays or async iterables and preserve driver errors.
- [What is the smallest useful typed aggregation pipeline?](issues/12-aggregation-coverage.md) — Support six repeatable stages. Infer group keys, sums, counts and projected aliases, then validate the final rows.
- [How can an application adopt MongoShape while older orders lack declared fields?](issues/16-existing-orders.md) — Keep shipping optional for older orders and default it to `null` on insert. Adopt projections and status updates before all orders can pass a full read.
- [How should field name mapping work across operations?](issues/17-field-name-mapping.md) — Resolve application names in the current document and report both paths when they differ. New aliases use literal names and copied documents keep their inner mappings.
- [How should a typed query or write read at the call site?](issues/11-query-api.md) — Use plain MongoDB-shaped objects, inline projections and a final options argument. Empty filters target every document on multi-document updates and deletes.
- [How should a pipeline expose fields after each stage?](issues/13-pipeline-api.md) — Chain stage methods from `aggregate({ session })`. Each stage offers the fields emitted by the previous stage, even when the caller saves the chain.
- [Which forms of query reuse must preserve inference?](issues/15-query-reuse.md) — Ordinary functions can share filters, projections, stage arguments and pipelines. Preserve complete alternatives, check every possible filter and keep pipeline branches independent.
- [What evidence will demonstrate the first release's guarantees?](issues/14-acceptance.md) — Test one npm tarball in a fresh application and an existing shop. Require exact type checks, editor review and real MongoDB results across the agreed version matrices.

## Fog

### Not yet specified

## Out of scope

- Implementing or publishing the package during this planning effort.
- Migrations, a command-line tool and model lifecycle hooks. The first release focuses on application data access.
- Designing a full Mongoose replacement with model instances or covering every aggregation operator. The target is plain documents and a small typed pipeline.
