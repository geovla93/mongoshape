import { reportOrdersBound, type Equal } from "./fixtures.types.js"
import { InferQueryRow } from "mongoshape"

export const paidTotals = reportOrdersBound
  .aggregate()
  .match({ status: "paid" })
  .group({
    _id: "$customerId",
    total: { $sum: "$amount" },
  })
const combinedContracts = reportOrdersBound.aggregate().group({
  _id: { customer: "$customerId", state: "$status" },
  low: { $min: "$amount" },
  high: { $max: "$amount" },
  mean: { $avg: "$amount" },
  total: { $sum: "$amount" },
  orders: { $count: {} },
})
type ExpectedCombinedContractRow = {
  _id: { customer: string; state: "open" | "paid" }
  low: number
  high: number
  mean: number
  total: number
  orders: number
}
const combinedContractRowExact: Equal<
  InferQueryRow<typeof combinedContracts>,
  ExpectedCombinedContractRow
> = true
const combinedRegroup = combinedContracts
  .project({ _id: 0, state: "$_id.state", total: 1, orders: 1 })
  .match({ state: "paid" })
  .group({ _id: "$state", total: { $sum: "$total" }, orders: { $sum: "$orders" } })
const combinedRegroupRowExact: Equal<
  InferQueryRow<typeof combinedRegroup>,
  { _id: "open" | "paid"; total: number; orders: number }
> = true
void combinedContractRowExact
void combinedRegroupRowExact
const savedPaidStages = <T>(pipeline: T) => pipeline
const factoryPaidTotals = () =>
  reportOrdersBound
    .aggregate()
    .match({ status: "paid" })
    .group({
      _id: "$customerId",
      total: { $sum: "$amount" },
      count: { $count: {} },
    })
const factoryPaidRows = savedPaidStages(factoryPaidTotals())
  .sort({ total: -1 })
  .skip(1)
  .limit(10)
  .project({ _id: 0, customerId: "$_id", total: 1, count: 1 })
  .toArray()
const factoryPaidRowsExact: Equal<
  Awaited<typeof factoryPaidRows>,
  { customerId: string; total: number; count: number }[]
> = true
void factoryPaidRowsExact
// @ts-expect-error a grouped pipeline cannot refer to a field removed by grouping.
void reportOrdersBound.aggregate().group({ _id: "$customerId" }).match({ amount: 1 })
export const qualifyingPaidTotals = paidTotals.match({ total: { $gte: 100 } })
export const rankedPaidTotals = paidTotals
  .sort({ total: -1, _id: 1 })
  .skip(1)
  .limit(10)
  .project({ _id: 0, customerId: "$_id", total: 1 })
const rankedRows = rankedPaidTotals.toArray()
const rankedRowsExact: Equal<
  Awaited<typeof rankedRows>,
  { customerId: string; total: number }[]
> = true
void rankedRowsExact
void paidTotals.sort({ total: 1 })
void paidTotals.skip(0).limit(1)
const dynamicPageSize: number = Math.random() > 0.5 ? 2 : 3
void paidTotals.skip(dynamicPageSize).limit(dynamicPageSize)
export declare const zeroOrOne: 0 | 1
// @ts-expect-error a union containing zero is not a valid limit.
void paidTotals.limit(zeroOrOne)
declare const negativeOrZero: -1 | 0
// @ts-expect-error every skip alternative must be nonnegative.
void paidTotals.skip(negativeOrZero)
const validPipelineSortAlternatives: { total: 1 } | { _id: 1; total: -1 } =
  Math.random() > 0.5 ? { total: 1 } : { _id: 1, total: -1 }
void paidTotals.sort(validPipelineSortAlternatives)
const validDisjointSortAlternatives: { total: 1 } | { _id: -1 } =
  Math.random() > 0.5 ? { total: 1 } : { _id: -1 }
void paidTotals.sort(validDisjointSortAlternatives)
void paidTotals.skip(9007199254740991).limit(9007199254740991)
const invalidSortAlternatives: { total: 1 } | { total: 1; removed: 1 } =
  Math.random() > 0.5 ? { total: 1 } : { total: 1, removed: 1 }
// @ts-expect-error every saved sort alternative must contain only current fields.
void paidTotals.sort(invalidSortAlternatives)
declare const optionalPipelineSort: { total?: 1 }
// @ts-expect-error a sort must declare at least one key in every alternative.
void paidTotals.sort(optionalPipelineSort)
// @ts-expect-error skip rejects negative literals.
void paidTotals.skip(-1)
// @ts-expect-error skip rejects non-integer literals.
void paidTotals.skip(1.5)
// @ts-expect-error skip rejects integers outside the safe range.
void paidTotals.skip(9007199254740992)
// @ts-expect-error limit requires a positive integer literal.
void paidTotals.limit(0)
// @ts-expect-error limit rejects non-integer literals.
void paidTotals.limit(1.5)
// @ts-expect-error limit rejects integers outside the safe range.
void paidTotals.limit(9007199254740992)
// @ts-expect-error sort requires at least one current scalar path.
void paidTotals.sort({})
// @ts-expect-error sort rejects fields removed by an earlier stage.
void rankedPaidTotals.sort({ _id: 1 })
// @ts-expect-error sort directions are limited to 1 and -1.
void paidTotals.sort({ total: 0 })
const qualifyingRows = qualifyingPaidTotals.toArray()
const qualifyingRowsExact: Equal<
  Awaited<typeof qualifyingRows>,
  { _id: string; total: number }[]
> = true
void qualifyingRowsExact
const paidTotalsShape: Equal<
  Awaited<ReturnType<typeof paidTotals.toArray>>[number],
  { _id: string; total: number }
> = true
const qualifyingShape: Equal<
  Awaited<ReturnType<typeof qualifyingPaidTotals.toArray>>[number],
  { _id: string; total: number }
> = true
void paidTotalsShape
void qualifyingShape
type ReportTotalIsAny = 0 extends 1 & Awaited<typeof qualifyingRows>[number]["total"] ? true : false
const reportTotalIsNotAny: ReportTotalIsAny extends false ? true : never = true
void reportTotalIsNotAny
async function assertAsyncReportRowType() {
  for await (const reportRow of qualifyingPaidTotals) {
    const reportRowExact: Equal<typeof reportRow, { _id: string; total: number }> = true
    const reportTotalNotAny: Equal<
      0 extends 1 & typeof reportRow.total ? true : false,
      false
    > = true
    void reportRowExact
    void reportTotalNotAny
  }
}
void assertAsyncReportRowType
