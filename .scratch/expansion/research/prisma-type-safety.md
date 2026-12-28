# What MongoShape can reuse from Prisma

Reviewed 2026-12-28 against the [Prisma ORM 8 MongoDB pipeline builder](https://www.prisma.io/docs/orm/reference/pipeline-builder) and the [ORM client’s MongoDB types](https://www.prisma.io/docs/orm/fundamentals/types#mongodb). This is a documentation review. The examples below target the proposed MongoShape API.

## Let the saved query describe the row

Prisma’s [result types](https://www.prisma.io/docs/orm/fundamentals/types#the-row-a-query-returns) separate a full scalar row (`Scalars`), a selection described in advance (`Shape`) and a row inferred from an existing query (`ResultType`). The last pattern fits 010. MongoShape already has [separate helpers for reads and inserts](../../../src/index.ts#L19-L22). A query adds the information that the collection definition lacks.

```ts
import type { InferQueryRow } from "mongoshape"

function makeReport(status: "open" | "paid") {
  return db.shopOrders.aggregate()
    .match({ status })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
}

type ReportRow = InferQueryRow<ReturnType<typeof makeReport>>
// { _id: string, total: number }
```

Check the inferred row against both consumption methods. Keep an independent expected type so two wrong inferences cannot pass by agreeing. A saved projection must also exclude discarded fields in the data returned to the application. Changing just the TypeScript annotation cannot remove a stored value.

## Apply the same rules across the package

The [implementation spec](../spec.md) applies each pattern to the existing public API and the expansion. The existing [editor fixture](../../../test/editor/editor.ts) covers saved filters, changing rows and update guards. Its [automated completion cases](../../../test/release-editor.mjs#L177-L213) concentrate on find and aggregation. Extend coverage to the other operations before relying on one good completion example as evidence for the package.

| Prisma evidence | Where it applies in MongoShape |
| --- | --- |
| The ORM client [maps application names](https://www.prisma.io/docs/orm/fundamentals/reading-data#select-fields) and narrows selections. | Check names from schema binding through nested fields, sort, projection and result errors. Preserve the difference between a possibly absent `findOne` result, a saved `find`, a count and a distinct scalar list. |
| [Optional filters](https://www.prisma.io/docs/orm/fundamentals/optional-filters#why-undefined-is-refused) illustrate how dropping an undefined condition can broaden a write. | Reject explicitly undefined filter values on all reads, updates, deletes and pipeline matches. Test false, zero, empty strings, nullable values and omitted keys independently. Preserve deliberate empty-filter rules. |
| The [client’s argument types](https://www.prisma.io/docs/orm/fundamentals/types#mongodb) distinguish creation, updates and filters. The [pipeline write API](https://www.prisma.io/docs/orm/reference/pipeline-builder#insertone-and-insertmany) has different checks. | Use the collection definition to derive distinct insert, update and result types. Keep insert defaults out of updates. Test single and batch inserts as strictly as reads. Check guarded changes against the actual filter and operation. |
| The [writing guide](https://www.prisma.io/docs/orm/fundamentals/writing-data#write-many-records) distinguishes one record from many. | Check which filters, options and return values each method admits. Keep the existing acknowledged IDs, counts and driver errors. Never retry a partially successful multi-write inside MongoShape. |

For equality on a known subset, an application can check a saved literal today with the existing public read type. The same value should work on every operation that accepts that filter.

```ts
import type { InferCollectionSelect } from "mongoshape"

type Order = InferCollectionSelect<typeof orders>
const paid = { status: "paid" } satisfies Pick<Order, "status">
const rows = db.shopOrders.find(paid, { projection: { id: 0, customerId: 1 } })
const count = await db.shopOrders.countDocuments(paid)
const totals = db.shopOrders.aggregate().match(paid)
```

This checks one equality condition. A partial read type cannot describe all filter operators. Keep operator and extra-key checks on each method, including for variables whose keys are still visible.

## Reuse the pipeline constraints

| Evidence from Prisma | MongoShape decision and acceptance example |
| --- | --- |
| [Stages](https://www.prisma.io/docs/orm/reference/pipeline-builder#pipeline-stages) expose the fields available at that point. [Grouping](https://www.prisma.io/docs/orm/reference/pipeline-builder#group) distinguishes keys from accumulators and checks malformed expressions during construction. | Extend the [existing pipeline](../../../src/collection/aggregate.ts#L411-L438) and object syntax. After grouping, offer `total`, reject `amount`, and reject an object containing two accumulator operators even when a JS caller skips TypeScript. |
| [Lookup](https://www.prisma.io/docs/orm/reference/pipeline-builder#lookup) gives the two sides separate field scopes. | In 017, use `from` to determine `foreignField` choices. Resolve `localField` against the current row. A projected `buyer` is available only locally, and `code` only on the customer side. Check both completions and errors. |
| [Facets](https://www.prisma.io/docs/orm/reference/pipeline-builder#run-several-sub-pipelines-with-facet) name independent lists of stages. [Write operations](https://www.prisma.io/docs/orm/reference/pipeline-builder#writes-after-match) illustrate restricting which methods are available at a given step. | In 018, expose a restricted builder to each callback. Even after chaining, a branch cannot execute queries. Check branch identity at runtime because two branches can have the same TypeScript shape. |
| [Static construction](https://www.prisma.io/docs/orm/reference/pipeline-builder#from) separates building a plan from executing it. | Share stage construction internally. A facet executes with the parent. Keep the existing lazy query and test fresh cursors, repeated consumption and one session. |
| [Prisma ORM 7](https://www.prisma.io/docs/orm/v7/prisma-client/type-safety) describes generated arguments and its [TypeScript guide](https://www.prisma.io/blog/satisfies-operator-ur8ys8ccq7zb) discusses preserving narrow reusable arguments with `satisfies`. | Check inline, saved and function-returned objects, including one invalid union member. Use `as const` for literals or `satisfies` with an available application type. Keep validation at the operation boundary for extra keys and guards. |

## Keep MongoShape’s guarantees

- Prisma’s [builder](https://www.prisma.io/docs/orm/reference/pipeline-builder#building-and-executing-a-pipeline) uses stored names and describes stage-dependent ID decoding. Keep application paths public in MongoShape and preserve the application driver’s declared BSON values before and after a join.
- The [unwind reference](https://www.prisma.io/docs/orm/reference/pipeline-builder#unwind) allows any field at compile time. In 014 offer only supported arrays present on every alternative. Reject a second unwind of a scalar, and check optionality after preservation.
- Prisma documents that the shape supplied to [`pipe`](https://www.prisma.io/docs/orm/reference/pipeline-builder#pipe) can disagree with the actual stage. Keep unsupported stages on the native driver. Derive and [validate](../../../src/collection/document.ts#L29-L92) the final result of every supported stage.
- The [MongoDB client guide](https://www.prisma.io/docs/orm/fundamentals/types#mongodb) also lists create, update and filter inputs. MongoShape’s update legality depends on the paired filter, so a standalone update type could only express part of the rule. Keep parent guards and conflicts checked at both update methods.
