import {
  collection,
  date,
  decimal128,
  array,
  mongoshape,
  number,
  object,
  objectId,
  oneOf,
  string,
} from "mongoshape"
import { Decimal128 } from "mongodb"
import type { InferCollectionInput, InferCollectionSelect, InferQueryRow } from "mongoshape"
import type { Db } from "mongodb"

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type IsAny<T> = 0 extends 1 & T ? true : false

declare const nativeDb: Db
const orders = collection("release-type-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  shipping: object("shipping_address", { postalCode: string("postal_code") })
    .nullable()
    .optional(),
})
const bound = mongoshape(nativeDb, { schema: { orders } }).orders

const completeOrders = collection("complete-release-type-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  status: oneOf(["open", "paid"]),
  amount: number(),
  placedAt: date(),
  price: decimal128(),
  shipping: object({ postalCode: string("postal_code") })
    .nullable()
    .optional(),
})
const completeBound = mongoshape(nativeDb, { schema: { orders: completeOrders } }).orders
const paidFind = completeBound.find({ status: "paid" })
type PaidFindRow = InferQueryRow<typeof paidFind>
const paidFindExact: Equal<
  PaidFindRow,
  {
    id: import("mongodb").ObjectId
    customerId: string
    status: "open" | "paid"
    amount: number
    placedAt: Date
    price: Decimal128
    shipping?: { postalCode: string } | null
  }
> = true
void paidFindExact
const customerProjection = completeBound.find(
  {},
  { projection: { id: 0, "shipping.postalCode": 1 } },
)
type CustomerProjectionRow = InferQueryRow<typeof customerProjection>
const customerProjectionExact: Equal<CustomerProjectionRow, { shipping?: { postalCode: string } }> =
  true
const customerProjectionRowNotAny: Equal<IsAny<CustomerProjectionRow>, false> = true
const customerProjectionLeafNotAny: Equal<
  IsAny<NonNullable<CustomerProjectionRow["shipping"]>["postalCode"]>,
  false
> = true
void [customerProjectionExact, customerProjectionRowNotAny, customerProjectionLeafNotAny]
const withoutAmount = completeBound.find({}, { projection: { amount: 0 } })
type WithoutAmountRow = InferQueryRow<typeof withoutAmount>
const withoutAmountExact: Equal<
  WithoutAmountRow,
  {
    id: import("mongodb").ObjectId
    customerId: string
    status: "open" | "paid"
    placedAt: Date
    price: Decimal128
    shipping?: { postalCode: string } | null
  }
> = true
void withoutAmountExact
const customerOrStatusOptions = (field: "customerId" | "status") =>
  field === "customerId"
    ? ({ projection: { id: 0, customerId: 1 } } as const)
    : ({ projection: { id: 0, status: 1 } } as const)
const customerOrStatusFind = completeBound.find({}, customerOrStatusOptions("customerId"))
type CustomerOrStatusRow = InferQueryRow<typeof customerOrStatusFind>
const customerOrStatusExact: Equal<
  CustomerOrStatusRow,
  { customerId: string } | { status: "open" | "paid" }
> = true
void customerOrStatusExact
declare const paidFindRow: WithoutAmountRow
// @ts-expect-error Excluded amount is absent from the query row.
void paidFindRow.amount
declare const customerOrStatusRow: CustomerOrStatusRow
// @ts-expect-error An alternative projection row needs narrowing.
void customerOrStatusRow.customerId

function makeReleaseReport() {
  return completeBound
    .aggregate()
    .match({ status: "paid" })
    .group({ _id: "$status", total: { $sum: "$amount" } })
}
const releaseReport = makeReleaseReport()
const releaseRenamed = releaseReport.project({ _id: 0, state: "$_id", total: 1 })
const releaseRegrouped = releaseRenamed.group({ _id: null, sum: { $sum: "$total" } })
type ReleaseReportRow = InferQueryRow<ReturnType<typeof makeReleaseReport>>
type ReleaseRenamedRow = InferQueryRow<typeof releaseRenamed>
type ReleaseRegroupedRow = InferQueryRow<typeof releaseRegrouped>
const reportExact: Equal<ReleaseReportRow, { _id: "open" | "paid"; total: number }> = true
const renamedExact: Equal<ReleaseRenamedRow, { state: "open" | "paid"; total: number }> = true
const regroupedExact: Equal<ReleaseRegroupedRow, { _id: null; sum: number }> = true
void [reportExact, renamedExact, regroupedExact]
const nullableAddressBranch = completeBound.aggregate().project({
  id: 0,
  copiedShipping: "$shipping",
})
type NullableAddressRow = InferQueryRow<typeof nullableAddressBranch>
const nullableAddressExact: Equal<
  NullableAddressRow,
  { copiedShipping?: { postalCode: string } | null }
> = true
void nullableAddressExact
const numericOperand = Math.random() > 0.5 ? "$amount" : "$price"
const decimalChoiceReport = completeBound
  .aggregate()
  .group({ _id: null, sum: { $sum: numericOperand } })
type DecimalChoiceRow = InferQueryRow<typeof decimalChoiceReport>
const decimalChoiceExact: Equal<DecimalChoiceRow, { _id: null; sum: number | Decimal128 }> = true
void decimalChoiceExact
const extremaReport = completeBound.aggregate().group({
  _id: null,
  low: { $min: "$amount" },
  latest: { $max: "$placedAt" },
})
type ExtremaReportRow = InferQueryRow<typeof extremaReport>
const extremaReportExact: Equal<ExtremaReportRow, { _id: null; low: number; latest: Date }> = true
const extremaReportIndependent: Equal<
  Awaited<ReturnType<typeof extremaReport.toArray>>[number],
  { _id: null; low: number; latest: Date }
> = true
const reshapedExtremaReport = extremaReport
  .match({ low: { $gte: 0 } })
  .project({ minimum: "$low", latest: 1 })
  .group({ _id: null, low: { $min: "$minimum" }, latest: { $max: "$latest" } })
type ReshapedExtremaReportRow = InferQueryRow<typeof reshapedExtremaReport>
const reshapedExtremaExact: Equal<
  ReshapedExtremaReportRow,
  { _id: null; low: number; latest: Date }
> = true
const reshapedExtremaIndependent: Equal<
  Awaited<ReturnType<typeof reshapedExtremaReport.toArray>>[number],
  { _id: null; low: number; latest: Date }
> = true
void [
  extremaReportExact,
  extremaReportIndependent,
  reshapedExtremaExact,
  reshapedExtremaIndependent,
]
type ToArrayRow = Awaited<ReturnType<typeof releaseReport.toArray>>[number]
const toArrayAgreement: Equal<ReleaseReportRow, ToArrayRow> = true
void toArrayAgreement
for await (const releaseReportRow of releaseReport) {
  const iteratorAgreement: Equal<typeof releaseReportRow, ReleaseReportRow> = true
  void iteratorAgreement
}
const unionQuery = Math.random() > 0.5 ? paidFind : releaseReport
type UnionQueryRow = InferQueryRow<typeof unionQuery>
const unionQueryExact: Equal<UnionQueryRow, PaidFindRow | ReleaseReportRow> = true
void unionQueryExact

type StructuralQuery<Row> = {
  toArray(): Promise<Row[]>
  [Symbol.asyncIterator](): AsyncIterator<Row>
}
type StructuralRow = InferQueryRow<StructuralQuery<{ source: "external" }>>
const structuralExact: Equal<StructuralRow, { source: "external" }> = true
void structuralExact
// @ts-expect-error A collection definition is not a query.
type DefinitionIsNotQuery = InferQueryRow<typeof completeOrders>
// @ts-expect-error An array does not expose the query consumers.
type ArrayIsNotQuery = InferQueryRow<readonly [{ source: "external" }]>
// @ts-expect-error findOne returns a promise of one row, not a query.
type FindOneIsNotQuery = InferQueryRow<ReturnType<typeof completeBound.findOne>>
// @ts-expect-error toArray returns a promise, not a query.
type ArrayPromiseIsNotQuery = InferQueryRow<ReturnType<typeof paidFind.toArray>>
// @ts-expect-error An array consumer alone is not the full query surface.
type ArrayConsumerIsNotQuery = InferQueryRow<{ toArray(): Promise<{ source: "external" }[]> }>
// @ts-expect-error An iterator alone is not the full query surface.
type IteratorConsumerIsNotQuery = InferQueryRow<AsyncIterable<{ source: "external" }>>
// @ts-expect-error A union containing a promise does not satisfy the query surface.
type MixedQueryIsNotQuery = InferQueryRow<typeof paidFind | Promise<{ source: "external" }>>
void (null as unknown as [
  DefinitionIsNotQuery,
  ArrayIsNotQuery,
  FindOneIsNotQuery,
  ArrayPromiseIsNotQuery,
  ArrayConsumerIsNotQuery,
  IteratorConsumerIsNotQuery,
  MixedQueryIsNotQuery,
])

const totals = bound.aggregate().group({ _id: "$customerId", total: { $sum: "$amount" } })
const rowsPromise = totals.toArray()
type TotalRow = Awaited<typeof rowsPromise>[number]
const totalRowExact: Equal<TotalRow, { _id: string; total: number }> = true
const totalPromiseNotAny: Equal<IsAny<typeof rowsPromise>, false> = true
const totalArrayNotAny: Equal<IsAny<Awaited<typeof rowsPromise>>, false> = true
const totalRowNotAny: Equal<IsAny<TotalRow>, false> = true
const totalHelperRowNotAny: Equal<IsAny<InferQueryRow<typeof totals>>, false> = true
const totalKeyNotAny: Equal<IsAny<TotalRow["_id"]>, false> = true
const totalNotAny: Equal<IsAny<TotalRow["total"]>, false> = true
const helperTotalNotAny: Equal<IsAny<InferQueryRow<typeof totals>["total"]>, false> = true
void [
  totalRowExact,
  totalPromiseNotAny,
  totalArrayNotAny,
  totalRowNotAny,
  totalHelperRowNotAny,
  totalKeyNotAny,
  totalNotAny,
  helperTotalNotAny,
]
declare const inferredTotalRow: TotalRow
// @ts-expect-error The released total is a number, not an open or unknown field.
void inferredTotalRow.missing

async function checkAsyncRows() {
  for await (const row of totals) {
    const exact: Equal<typeof row, { _id: string; total: number }> = true
    const notAny: Equal<IsAny<typeof row.total>, false> = true
    void [exact, notAny]
    // @ts-expect-error Async rows retain the exact grouped shape.
    void row.amount
  }
}
void checkAsyncRows

const postalRows = bound.find({}, { projection: { id: 0, "shipping.postalCode": 1 } }).toArray()
type PostalRow = Awaited<typeof postalRows>[number]
const postalExact: Equal<PostalRow, { shipping?: { postalCode: string } }> = true
const postalPromiseNotAny: Equal<IsAny<typeof postalRows>, false> = true
const postalArrayNotAny: Equal<IsAny<Awaited<typeof postalRows>>, false> = true
const postalRowNotAny: Equal<IsAny<PostalRow>, false> = true
const shippingObjectNotAny: Equal<IsAny<NonNullable<PostalRow["shipping"]>>, false> = true
const postalNotAny: Equal<IsAny<NonNullable<PostalRow["shipping"]>["postalCode"]>, false> = true
void [
  postalExact,
  postalPromiseNotAny,
  postalArrayNotAny,
  postalRowNotAny,
  shippingObjectNotAny,
  postalNotAny,
]
declare const inferredPostalRow: PostalRow
// @ts-expect-error The nested projection preserves only the selected mapped leaf.
void inferredPostalRow.amount

type ReplacedPostalCode = { shipping: { postalCode: any } }["shipping"]["postalCode"]
// @ts-expect-error A deep any regression must fail the public assertion.
const anyPostalSubstitutionRejected: Equal<IsAny<ReplacedPostalCode>, false> = true
void anyPostalSubstitutionRejected

type ReplacedTotal = { _id: string; total: any }["total"]
// @ts-expect-error A total any regression must fail the public assertion.
const anyTotalSubstitutionRejected: Equal<IsAny<ReplacedTotal>, false> = true
void anyTotalSubstitutionRejected

const alternateIdDefinition = collection("alternate-id-orders", {
  orderId: objectId("_id"),
  _id: string("legacy_id"),
  status: oneOf(["open", "paid"]).default("open"),
  tags: array(string().nullable()).optional(),
  shipping: object({ postalCode: string("postal_code") })
    .nullable()
    .optional(),
})
declare const secondNativeDb: Db
const firstAlternateBinding = mongoshape(nativeDb, {
  schema: { alternateOrders: alternateIdDefinition },
})
const secondAlternateBinding = mongoshape(secondNativeDb, {
  schema: { alternateOrders: alternateIdDefinition },
})
void [firstAlternateBinding.alternateOrders, secondAlternateBinding.alternateOrders]
type AlternateSelect = InferCollectionSelect<typeof alternateIdDefinition>
type AlternateInput = InferCollectionInput<typeof alternateIdDefinition>
const alternateSelectExact: Equal<
  AlternateSelect,
  {
    orderId: import("mongodb").ObjectId
    _id: string
    status: "open" | "paid"
    tags?: (string | null)[]
    shipping?: { postalCode: string } | null
  }
> = true
const alternateInputExact: Equal<
  AlternateInput,
  {
    orderId?: import("mongodb").ObjectId
    _id: string
    status?: "open" | "paid"
    tags?: (string | null)[]
    shipping?: { postalCode: string } | null
  }
> = true
void [alternateSelectExact, alternateInputExact]
const alternateIdProjection = firstAlternateBinding.alternateOrders.find(
  {},
  { projection: { _id: 1 } },
)
type AlternateProjectionRow = InferQueryRow<typeof alternateIdProjection>
const alternateProjectionExact: Equal<
  AlternateProjectionRow,
  { orderId: import("mongodb").ObjectId; _id: string }
> = true
void alternateProjectionExact
// @ts-expect-error An array cannot be traversed to select a distinct scalar path.
void firstAlternateBinding.alternateOrders.distinct("tags.0", {})

// Installed public imports cover every operation family and the composed report.
const operationCount = completeBound.countDocuments({ status: "paid" })
const operationCountExact: Equal<typeof operationCount, Promise<number>> = true
const operationDistinct = completeBound.distinct("status", { amount: { $gte: 0 } })
const operationDistinctExact: Equal<typeof operationDistinct, Promise<("open" | "paid")[]>> = true
const operationInsert = completeBound.insertOne({
  customerId: "c1",
  status: "paid",
  amount: 12,
  placedAt: new Date(),
  price: Decimal128.fromString("12"),
})
const operationInsertExact: Equal<
  typeof operationInsert,
  Promise<import("mongodb").ObjectId>
> = true
const operationBatch = completeBound.insertMany([
  {
    customerId: "c1",
    status: "open",
    amount: 12,
    placedAt: new Date(),
    price: Decimal128.fromString("12"),
  },
])
const operationBatchExact: Equal<
  typeof operationBatch,
  Promise<import("mongodb").ObjectId[]>
> = true
const operationUpdateOne = completeBound.updateOne({ status: "open" }, { $set: { status: "paid" } })
const operationUpdateMany = completeBound.updateMany(
  { amount: { $gte: 0 } },
  { $inc: { amount: 1 } },
)
const operationDeleteOne = completeBound.deleteOne({ status: "paid" })
const operationDeleteMany = completeBound.deleteMany({ status: "open" })
const updateCountsAreNumbers: Equal<
  | Awaited<typeof operationUpdateOne>["matchedCount"]
  | Awaited<typeof operationUpdateOne>["modifiedCount"]
  | Awaited<typeof operationUpdateMany>["matchedCount"]
  | Awaited<typeof operationUpdateMany>["modifiedCount"],
  number
> = true
const deleteCountsAreNumbers: Equal<
  Awaited<typeof operationDeleteOne> | Awaited<typeof operationDeleteMany>,
  number
> = true
void [
  operationCountExact,
  operationDistinctExact,
  operationInsertExact,
  operationBatchExact,
  updateCountsAreNumbers,
  deleteCountsAreNumbers,
]

const reportCustomers = collection("release-report-customers", {
  id: objectId("_id"),
  code: string("customer_code"),
  label: string("display_name"),
})
const reportBinding = mongoshape(nativeDb, {
  schema: { orders: completeOrders, customers: reportCustomers },
})
const composedReport = reportBinding.orders
  .aggregate()
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })
  .facet({
    leaders: (branch) =>
      branch
        .sort({ total: -1 })
        .limit(2)
        .lookup({ from: "customers", localField: "_id", foreignField: "code", as: "matches" })
        .unwind("$matches", { preserveNullAndEmptyArrays: true }),
    summary: (branch) =>
      branch.group({ _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } }),
  })
type ComposedReportRow = InferQueryRow<typeof composedReport>
const composedReportExact: Equal<
  ComposedReportRow,
  {
    leaders: Array<{
      _id: string
      total: number
      matches?: { id: import("mongodb").ObjectId; code: string; label: string }
    }>
    summary: { _id: null; customers: number; revenue: number }[]
  }
> = true
void composedReportExact
