import { collection, objectId, number, decimal128, mongoshape } from "mongoshape"
import { nativeDb, type Equal, reportOrdersBound } from "./fixtures.types.js"
import { Decimal128, ObjectId } from "mongodb"
import { projectionDb } from "./projection.types.js"
import { chooseAlias, conditionalAliases } from "./pipeline-projection.types.js"
import { paidTotals, zeroOrOne } from "./aggregation.types.js"

const conditionalSumDefinition = collection("conditional-sums", {
  id: objectId("_id"),
  amount: number(),
  fee: number().optional(),
  price: decimal128("unit_price"),
  maybePrice: decimal128().nullable(),
})
export const conditionalSums = mongoshape(nativeDb, {
  schema: { conditionalSums: conditionalSumDefinition },
}).conditionalSums
export declare const choosePrice: boolean
const sumRef = choosePrice ? "$price" : "$amount"
const conditionalTotals = conditionalSums
  .aggregate()
  .group({ _id: null, total: { $sum: sumRef }, rows: { $count: {} } })
const conditionalRows = conditionalTotals.toArray()
const conditionalRow = (await conditionalRows)[0]!
const conditionalTotalExact: Equal<typeof conditionalRow.total, number | Decimal128> = true
void conditionalTotalExact
const directDecimalTotals = conditionalSums
  .aggregate()
  .group({ _id: null, total: { $sum: "$price" } })
  .toArray()
const directDecimalExact: Equal<Awaited<typeof directDecimalTotals>[number]["total"], Decimal128> =
  true
void directDecimalExact
const conditionalCountExact: Equal<typeof conditionalRow.rows, number> = true
void conditionalCountExact
for await (const row of conditionalTotals) {
  const iteratedTotalExact: Equal<typeof row.total, number | Decimal128> = true
  void iteratedTotalExact
  // @ts-expect-error A conditional total must be narrowed before numeric methods.
  row.total.toFixed(2)
  if (typeof row.total === "number") {
    row.total.toFixed(2)
  } else {
    const decimalTotal: Decimal128 = row.total
    void decimalTotal
  }
}
const regroupedConditionalTotals = conditionalTotals.group({
  _id: null,
  total: { $sum: "$total" },
})
const regroupedConditionalRows = regroupedConditionalTotals.toArray()
const regroupedConditionalExact: Equal<
  Awaited<typeof regroupedConditionalRows>[number]["total"],
  number | Decimal128
> = true
void regroupedConditionalExact
for await (const row of regroupedConditionalTotals) {
  const regroupedIteratedExact: Equal<typeof row.total, number | Decimal128> = true
  void regroupedIteratedExact
  if (typeof row.total === "number") {
    row.total.toFixed(2)
  } else {
    const decimalTotal: Decimal128 = row.total
    void decimalTotal
  }
}
const projectedConditionalSource = conditionalSums.aggregate().project({ id: 0, source: sumRef })
const projectedConditionalTotals = projectedConditionalSource.group({
  _id: null,
  total: { $sum: "$source" },
})
const projectedConditionalRows = projectedConditionalTotals.toArray()
const projectedConditionalExact: Equal<
  Awaited<typeof projectedConditionalRows>[number]["total"],
  number | Decimal128
> = true
void projectedConditionalExact
for await (const row of projectedConditionalTotals) {
  const projectedIteratedExact: Equal<typeof row.total, number | Decimal128> = true
  void projectedIteratedExact
  if (typeof row.total === "number") {
    row.total.toFixed(2)
  } else {
    const decimalTotal: Decimal128 = row.total
    void decimalTotal
  }
}
// @ts-expect-error A mixed conditional sum must be narrowed before matching a number.
conditionalTotals.match({ total: 3 })
void conditionalTotals.match({ rows: 3 })
const maybeDecimalSource = choosePrice ? "$price" : "$maybePrice"
// @ts-expect-error Nullable Decimal128 paths are not valid sum sources.
conditionalSums.aggregate().group({ _id: null, total: { $sum: maybeDecimalSource } })
const optionalNumberSource = choosePrice ? "$amount" : "$fee"
const optionalNumberTotals = conditionalSums.aggregate().group({
  _id: null,
  total: { $sum: optionalNumberSource },
})
const optionalNumberRows = optionalNumberTotals.toArray()
const optionalNumberExact: Equal<Awaited<typeof optionalNumberRows>[number]["total"], number> = true
void optionalNumberExact
const completeGroupAlternatives = choosePrice
  ? ({ _id: null, total: { $sum: "$price" } } as const)
  : ({ _id: null, total: { $sum: "$amount" } } as const)
const completeGroupRows = conditionalSums.aggregate().group(completeGroupAlternatives).toArray()
const completeGroupExact: Equal<
  Awaited<typeof completeGroupRows>[number]["total"],
  Decimal128 | number
> = true
void completeGroupExact

const idColumns = (only: boolean) => (only ? ({ id: 1 } as const) : ({ id: 1, amount: 1 } as const))
const idChoice = projectionDb.aggregate().project(idColumns(chooseAlias))
const idChoiceRows = await idChoice.toArray()
const idChoiceExact: Equal<
  typeof idChoiceRows,
  ({ id: ObjectId } | { id: ObjectId; amount: number })[]
> = true
// @ts-expect-error ID-only rows omit amount.
void idChoiceRows[0]!.amount
// @ts-expect-error No amount on the ID-only branch.
idChoice.sort({ amount: 1 })
declare const overlappingChoice: { amount: 1 } | { amount: 1; id: 0 | 1 }
// @ts-expect-error The larger alternative can drop the root ID.
projectionDb.aggregate().project(overlappingChoice)
declare const safeChoice: { amount: 1 } | { amount: 1; id: 0 }
void projectionDb.aggregate().project(safeChoice)

const mixedKey = conditionalSums.aggregate().group({ _id: sumRef })
// @ts-expect-error The key can be Decimal128.
mixedKey.match({ _id: 5 })
const summedKeys = mixedKey.group({ _id: null, total: { $sum: "$_id" } })
const keysTotal = (await summedKeys.toArray())[0]!.total
const keysExact: Equal<typeof keysTotal, number | Decimal128> = true
// @ts-expect-error Decimal128 has no toFixed.
keysTotal.toFixed(2)
const componentKey = reportOrdersBound.aggregate().group({
  _id: { customer: "$customerId", state: "$status" },
  total: { $sum: "$amount" },
})
const paidComponentKey = componentKey.match({ "_id.state": "paid" }).sort({ "_id.customer": 1 })
const componentProjection = paidComponentKey.project({
  _id: 0,
  customerId: "$_id.customer",
  total: 1,
})
const componentRegroup = componentKey.group({ _id: "$_id.state", total: { $sum: "$total" } })
const copiedComponentKey = componentKey
  .project({ _id: 0, key: "$_id" })
  .match({ "key.state": "paid" })
const copiedComponentRows = await copiedComponentKey.toArray()
const copiedComponentRow = copiedComponentRows[0]!
const copiedComponentKeyExact: Equal<
  typeof copiedComponentRow.key,
  { customer: string; state: "open" | "paid" }
> = true
const componentKeyRows = await componentKey.toArray()
const componentKeyRowsExact: Equal<
  typeof componentKeyRows,
  { _id: { customer: string; state: "open" | "paid" }; total: number }[]
> = true
const componentProjectionRows = await componentProjection.toArray()
const componentProjectionRowsExact: Equal<
  typeof componentProjectionRows,
  { customerId: string; total: number }[]
> = true
void [
  componentKeyRowsExact,
  componentProjectionRowsExact,
  copiedComponentKeyExact,
  componentRegroup,
]
// @ts-expect-error A whole embedded key cannot be sorted.
componentKey.sort({ _id: 1 })
// @ts-expect-error Key component names are literal and complete.
componentKey.match({ "_id.customer_id": "c1" })
// @ts-expect-error The source field is not carried through grouping.
componentKey.match({ customerId: "c1" })
// @ts-expect-error Component choices stay constrained after grouping.
componentKey.match({ "_id.state": "pending" })
// @ts-expect-error Missing component names are rejected.
componentKey.match({ "_id.unknown": "x" })
const mixedSource = conditionalSums
  .aggregate()
  .project({ id: 0, v: choosePrice ? "$maybePrice" : "$amount" })
// @ts-expect-error One possible decimal source is nullable.
mixedSource.group({ _id: null, total: { $sum: "$v" } })
void [idChoiceExact, keysExact]

const wideAliasQuery = conditionalAliases
  .aggregate()
  .project({
    id: 0,
    v0: chooseAlias ? "$customerId" : "$amount",
    v1: chooseAlias ? "$customerId" : "$amount",
    v2: chooseAlias ? "$customerId" : "$amount",
    v3: chooseAlias ? "$customerId" : "$amount",
    v4: chooseAlias ? "$customerId" : "$amount",
    v5: chooseAlias ? "$customerId" : "$amount",
    v6: chooseAlias ? "$customerId" : "$amount",
    v7: chooseAlias ? "$customerId" : "$amount",
    v8: chooseAlias ? "$customerId" : "$amount",
    v9: chooseAlias ? "$customerId" : "$amount",
  })
  .match({ v0: { $exists: true } })
const wideRows = await wideAliasQuery.toArray()
const wideExact: Equal<(typeof wideRows)[number]["v9"], string | number> = true
for await (const row of wideAliasQuery) {
  const exact: Equal<typeof row.v9, string | number> = true
  void exact
}
// @ts-expect-error The selected field can be a string.
wideAliasQuery.match({ v0: 1 })
// @ts-expect-error Logical filters must also work for the string alternative.
wideAliasQuery.match({ $or: [{ $and: [{ v0: { $gte: 1 } }] }] })
const copiedWideRows = await wideAliasQuery.project({ copied: "$v9" }).toArray()
const copiedWideExact: Equal<typeof copiedWideRows, { copied: string | number }[]> = true
void [wideExact, copiedWideExact]

for await (const row of idChoice) {
  const exact: Equal<typeof row, { id: ObjectId } | { id: ObjectId; amount: number }> = true
  // @ts-expect-error Only one alternative includes amount.
  void row.amount
  if ("amount" in row) row.amount.toFixed(2)
  void exact
}
const groupedIdColumns = (only: boolean) =>
  only ? ({ _id: 1 } as const) : ({ _id: 1, total: 1 } as const)
const groupedIdChoice = paidTotals.project(groupedIdColumns(chooseAlias))
const groupedIdRows = await groupedIdChoice.toArray()
const groupedIdExact: Equal<
  typeof groupedIdRows,
  ({ _id: string } | { _id: string; total: number })[]
> = true
// @ts-expect-error The group key can be the only remaining field.
groupedIdChoice.sort({ total: 1 })
for await (const row of groupedIdChoice) {
  const exact: Equal<typeof row, (typeof groupedIdRows)[number]> = true
  if ("total" in row) row.total.toFixed(2)
  void exact
}
const dottedColumns = (shipping: boolean) =>
  shipping ? ({ "shipping.postalCode": 1 } as const) : ({ amount: 1 } as const)
const dottedChoiceRows = await projectionDb
  .aggregate()
  .project(dottedColumns(chooseAlias))
  .toArray()
const dottedChoiceExact: Equal<
  typeof dottedChoiceRows,
  ({ id: ObjectId; shipping?: { postalCode: string } } | { id: ObjectId; amount: number })[]
> = true
void [groupedIdExact, dottedChoiceExact]
const returnedOverlap = (withId: boolean) =>
  withId ? ({ amount: 1, id: zeroOrOne } as const) : ({ amount: 1 } as const)
// @ts-expect-error A function can return an ambiguous ID flag.
projectionDb.aggregate().project(returnedOverlap(chooseAlias))
declare const extraColumn: { amount: 1 } | { amount: 1; typo: 1 }
// @ts-expect-error The extra field must be declared.
projectionDb.aggregate().project(extraColumn)
declare const mixedColumns: { amount: 1 } | { amount: 1; customerId: 0 }
// @ts-expect-error The larger selection mixes inclusion and exclusion.
projectionDb.aggregate().project(mixedColumns)
// @ts-expect-error Explicit undefined is not an absent projection key.
projectionDb.aggregate().project({ id: 1, amount: undefined })

const mixedKeyRows = await mixedKey.toArray()
const mixedKeyExact: Equal<typeof mixedKeyRows, { _id: number | Decimal128 }[]> = true
for await (const row of mixedKey) {
  const exact: Equal<typeof row._id, number | Decimal128> = true
  void exact
}
for await (const row of summedKeys) {
  const exact: Equal<typeof row.total, number | Decimal128> = true
  // @ts-expect-error The total can be Decimal128.
  row.total.toFixed(2)
  void exact
}
const copiedAmounts = conditionalSums
  .aggregate()
  .project({ id: 0, selected: choosePrice ? "$fee" : "$price", price: 1 })
  .project({ copied: "$selected", price: 1 })
  .group({ _id: null, total: { $sum: "$copied" }, price: { $sum: "$price" }, rows: { $count: {} } })
const copiedAmountsRows = await copiedAmounts.toArray()
const copiedAmountsExact: Equal<
  typeof copiedAmountsRows,
  { _id: null; total: number | Decimal128; price: Decimal128; rows: number }[]
> = true
void [mixedKeyExact, copiedAmountsExact]
