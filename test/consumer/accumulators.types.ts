import {
  collection,
  objectId,
  number,
  decimal128,
  date,
  array,
  string,
  object,
  mongoshape,
  InferQueryRow,
} from "mongoshape"
import { nativeDb, type Equal } from "./fixtures.types.js"
import { Decimal128 } from "mongodb"
import { choosePrice, conditionalSums } from "./group.types.js"

const extremaDefinition = collection("extrema-orders", {
  id: objectId("_id"),
  amount: number(),
  decimalAmount: decimal128(),
  optionalDecimalAmount: decimal128().optional(),
  placedAt: date(),
  tags: array(string()),
  maybeAmount: number().nullable().optional(),
  detail: object({ value: number() }).nullable().optional(),
})
const extremaOrders = mongoshape(nativeDb, {
  schema: { extremaOrders: extremaDefinition },
}).extremaOrders
const extremaRows = extremaOrders
  .aggregate()
  .group({
    _id: null,
    low: { $min: "$amount" },
    high: { $max: "$amount" },
    latest: { $max: "$placedAt" },
    lowDecimal: { $min: "$decimalAmount" },
    maybe: { $min: "$maybeAmount" },
    nested: { $max: "$detail.value" },
  })
  .toArray()
declare const extremaRow: Awaited<typeof extremaRows>[number]
const extremaFieldProbes: [number, number, Date, Decimal128, number | null, number | null] = [
  extremaRow.low,
  extremaRow.high,
  extremaRow.latest,
  extremaRow.lowDecimal,
  extremaRow.maybe,
  extremaRow.nested,
]
void extremaFieldProbes
void extremaRows
const averageReport = extremaOrders.aggregate().group({
  _id: null,
  mean: { $avg: "$amount" },
  decimalMean: { $avg: "$decimalAmount" },
  optionalDecimalMean: { $avg: "$optionalDecimalAmount" },
  maybeDecimalMean: { $avg: "$maybeAmount" },
  chosenMean: { $avg: choosePrice ? "$amount" : "$decimalAmount" },
  rows: { $count: {} },
})
type AverageReportRow = InferQueryRow<typeof averageReport>
const averageReportExact: Equal<
  AverageReportRow,
  {
    _id: null
    mean: number
    decimalMean: Decimal128
    optionalDecimalMean: Decimal128 | null
    maybeDecimalMean: number | null
    chosenMean: number | Decimal128
    rows: number
  }
> = true
void averageReportExact
// @ts-expect-error Dates are not average operands.
extremaOrders.aggregate().group({ _id: null, mean: { $avg: "$placedAt" } })
// @ts-expect-error Average accumulator operands must be numeric references.
extremaOrders.aggregate().group({ _id: null, mean: { $avg: "$tags" } })
// @ts-expect-error Average accumulator expressions cannot mix operators.
extremaOrders.aggregate().group({ _id: null, mean: { $avg: "$amount", $sum: "$amount" } })
declare const malformedAverageChoice: { $avg: "$amount" } | { $avg: "$amount"; extra: true }
// @ts-expect-error Every possible average accumulator alternative must be exact.
extremaOrders.aggregate().group({ _id: null, mean: malformedAverageChoice })
// @ts-expect-error Average rejects unrecognized accumulator operators.
extremaOrders.aggregate().group({ _id: null, mean: { $average: "$amount" } })
const extremaFiltered = extremaOrders
  .aggregate()
  .group({ _id: null, low: { $min: "$amount" } })
  .match({ low: { $gte: 0 } })
const extremaProjected = extremaFiltered.project({ low: 1 })
const extremaRegrouped = extremaProjected.group({ _id: null, high: { $max: "$low" } })
void extremaRegrouped
declare const extremaChoice: "$amount" | "$decimalAmount"
const extremaAlternative = extremaOrders
  .aggregate()
  .group({ _id: null, high: { $max: extremaChoice } })
declare const extremaAlternativeRow: Awaited<ReturnType<typeof extremaAlternative.toArray>>[number]
const extremaAlternativeValue: number | Decimal128 = extremaAlternativeRow.high
void extremaAlternativeValue
declare const invalidExtremaChoice: "$amount" | "$status"
// @ts-expect-error Every possible extrema reference must have a supported scalar kind.
extremaOrders.aggregate().group({ _id: null, high: { $max: invalidExtremaChoice } })
declare const broadExtremaReference: string
// @ts-expect-error Extrema reject broad string references.
extremaOrders.aggregate().group({ _id: null, high: { $max: broadExtremaReference } })
// @ts-expect-error Extrema reject string paths.
extremaOrders.aggregate().group({ _id: null, low: { $min: "$id" } })
// @ts-expect-error Extrema reject array paths.
extremaOrders.aggregate().group({ _id: null, low: { $max: "$tags" } })
// @ts-expect-error Date is not an average operand.
extremaOrders.aggregate().group({ _id: null, latest: { $avg: "$placedAt" } })
// @ts-expect-error Accumulators must have exactly one operator.
extremaOrders.aggregate().group({ _id: null, low: { $min: "$amount", extra: 1 } })
// @ts-expect-error An extrema accumulator cannot define both operators.
extremaOrders.aggregate().group({ _id: null, low: { $min: "$amount", $max: "$amount" } })
declare const extraSumKey: { $sum: "$amount" } | { $sum: "$amount"; extra: 1 }
// @ts-expect-error An accumulator expression must have exactly one operator.
conditionalSums.aggregate().group({ _id: null, total: extraSumKey })
declare const nonemptyCount: { $count: {} } | { $count: { extra: 1 } }
// @ts-expect-error Every possible count argument must be empty.
conditionalSums.aggregate().group({ _id: null, rows: nonemptyCount })

const nestedAmounts = collection("nested-amounts", {
  id: objectId("_id"),
  fee: object({ value: number(), code: string() }).optional(),
  price: object({ value: decimal128(), currency: string() }),
  optionalPrice: decimal128().optional(),
  discount: object({ value: decimal128() }).optional(),
})
const nestedAmountsQuery = mongoshape(nativeDb, {
  schema: { nestedAmounts },
}).nestedAmounts.aggregate()
const selectedAmounts = nestedAmountsQuery.project({
  id: 0,
  selected: choosePrice ? "$fee" : "$price",
})
void selectedAmounts.match({ "selected.value": { $exists: true } }).sort({ "selected.value": 1 })
void selectedAmounts.project({ "selected.value": 1 })
// @ts-expect-error Only fees have a code.
selectedAmounts.match({ "selected.code": "A" })
// @ts-expect-error Only prices have a currency.
selectedAmounts.group({ _id: "$selected.currency" })
// @ts-expect-error A missing field cannot be copied.
selectedAmounts.project({ code: "$selected.code" })
// @ts-expect-error A missing field cannot be selected.
selectedAmounts.project({ "selected.currency": 1 })
// @ts-expect-error Sort must work for either object.
selectedAmounts.sort({ "selected.code": 1 })
const nestedTotals = selectedAmounts
  .project({ copied: "$selected.value" })
  .group({ _id: "$copied", total: { $sum: "$copied" } })
const nestedTotalsRows = await nestedTotals.toArray()
const nestedTotalsExact: Equal<
  typeof nestedTotalsRows,
  { _id: number | Decimal128 | null; total: number | Decimal128 }[]
> = true
void nestedTotalsExact
void nestedTotals.group({ _id: null, total: { $sum: "$_id" } })
const optionalPrices = nestedAmountsQuery.project({
  id: 0,
  value: choosePrice ? "$fee.value" : "$optionalPrice",
})
// @ts-expect-error An optional decimal cannot be summed.
optionalPrices.group({ _id: null, total: { $sum: "$value" } })
const discounts = nestedAmountsQuery.project({
  id: 0,
  selected: choosePrice ? "$fee" : "$discount",
})
// @ts-expect-error The decimal has an optional parent.
discounts.group({ _id: null, total: { $sum: "$selected.value" } })

declare const impossibleAccumulator: { _id: null; total: never }
// @ts-expect-error A supplied accumulator must have a valid expression.
conditionalSums.aggregate().group(impossibleAccumulator)
declare const undefinedAccumulator: { _id: null; total?: undefined }
// @ts-expect-error Explicit undefined differs from an inferred absent key.
conditionalSums.aggregate().group(undefinedAccumulator)
const sumOrCount = (sum: boolean) =>
  sum ? ({ $sum: "$price" } as const) : ({ $count: {} } as const)
const sumOrCountRows = await conditionalSums
  .aggregate()
  .group({ _id: null, value: sumOrCount(choosePrice) })
  .toArray()
const sumOrCountExact: Equal<typeof sumOrCountRows, { _id: null; value: Decimal128 | number }[]> =
  true
void sumOrCountExact
