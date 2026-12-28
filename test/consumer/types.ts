import { ObjectId, Decimal128, Binary, UUID, type ClientSession, type Db } from "mongodb"
import {
  collection,
  mongoshape,
  number,
  objectId,
  string,
  type InferCollectionSelect,
  type InferCollectionInput,
  type InferQueryRow,
  boolean,
  array,
  date,
  oneOf,
  decimal128,
  binary,
  uuid,
  object,
} from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
})
const paymentOrders = collection("payment-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  status: oneOf(["open", "paid"]),
})
declare const nativeDb: Db
const db = mongoshape(nativeDb, { schema: { shopOrders: orders } })
const paymentOrdersBound = mongoshape(nativeDb, { schema: { paymentOrders } }).paymentOrders
const paymentUpdate = paymentOrdersBound.updateOne(
  { customerId: "c1" },
  { $set: { status: "paid" } },
)
const updateResultExact: Equal<
  Awaited<typeof paymentUpdate>,
  { matchedCount: number; modifiedCount: number }
> = true
void updateResultExact
const reportDefinition = collection("paid-order-reports", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]),
})
const reportOrdersBound = mongoshape(nativeDb, {
  schema: { reportOrders: reportDefinition },
}).reportOrders
const facetJoinCustomerDefinition = collection("facet-join-customers", {
  id: objectId("_id"),
  code: string("customer_code"),
  displayName: string("display_name"),
  profile: object("profile_doc", { label: string("full_label") }).optional(),
})
const facetJoinBound = mongoshape(nativeDb, {
  schema: { reportOrders: reportDefinition, shopCustomers: facetJoinCustomerDefinition },
})
const wideSortDefinition = collection("wide-sort-orders", {
  id: objectId("_id"),
  field00: number(),
  field01: number(),
  field02: number(),
  field03: number(),
  field04: number(),
  field05: number(),
  field06: number(),
  field07: number(),
  field08: number(),
  field09: number(),
  field10: number(),
  field11: number(),
  field12: number(),
  field13: number(),
  field14: number(),
  field15: number(),
  field16: number(),
  field17: number(),
  field18: number(),
  field19: number(),
  field20: number(),
  field21: number(),
  field22: number(),
  field23: number(),
  field24: number(),
  field25: number(),
  field26: number(),
  field27: number(),
  field28: number(),
  field29: number(),
  field30: number(),
  field31: number(),
})
const wideSortOrders = mongoshape(nativeDb, { schema: { wideSort: wideSortDefinition } }).wideSort
const width32Sort = {
  field00: 1,
  field01: 1,
  field02: 1,
  field03: 1,
  field04: 1,
  field05: 1,
  field06: 1,
  field07: 1,
  field08: 1,
  field09: 1,
  field10: 1,
  field11: 1,
  field12: 1,
  field13: 1,
  field14: 1,
  field15: 1,
  field16: 1,
  field17: 1,
  field18: 1,
  field19: 1,
  field20: 1,
  field21: 1,
  field22: 1,
  field23: 1,
  field24: 1,
  field25: 1,
  field26: 1,
  field27: 1,
  field28: 1,
  field29: 1,
  field30: 1,
  field31: 1,
} as const
void wideSortOrders.find({}, { sort: width32Sort })
void wideSortOrders.findOne({}, { sort: width32Sort })
void wideSortOrders.aggregate().sort(width32Sort)
const width33Sort = { id: 1, ...width32Sort } as const
// @ts-expect-error find sort arguments are limited to 32 declared fields.
void wideSortOrders.find({}, { sort: width33Sort })
// @ts-expect-error findOne sort arguments are limited to 32 declared fields.
void wideSortOrders.findOne({}, { sort: width33Sort })
// @ts-expect-error visible sort arguments are limited to 32 declared fields.
void wideSortOrders.aggregate().sort(width33Sort)
declare const validWideSortAlternatives: typeof width32Sort | { id: -1 }
void wideSortOrders.find({}, { sort: validWideSortAlternatives })
void wideSortOrders.findOne({}, { sort: validWideSortAlternatives })
declare const invalidWideSortAlternatives: typeof width33Sort | { id: -1 }
// @ts-expect-error every find sort alternative must have at most 32 fields.
void wideSortOrders.find({}, { sort: invalidWideSortAlternatives })
// @ts-expect-error every findOne sort alternative must have at most 32 fields.
void wideSortOrders.findOne({}, { sort: invalidWideSortAlternatives })
const paidTotals = reportOrdersBound
  .aggregate()
  .match({ status: "paid" })
  .group({
    _id: "$customerId",
    total: { $sum: "$amount" },
  })
const paidReport = paidTotals.facet({
  leaders: (branch) =>
    branch.sort({ total: -1, _id: 1 }).limit(1).project({ _id: 0, customerId: "$_id", total: 1 }),
  summary: (branch) =>
    branch.group({
      _id: null,
      customers: { $count: {} },
      revenue: { $sum: "$total" },
    }),
})
declare const broadFacetName: string
// @ts-expect-error A computed broad string cannot define a checked facet alias.
void paidTotals.facet({ [broadFacetName]: (branch) => branch.limit(1) })
const savedFacetCallback = (_branch: unknown): never => {
  throw new Error("type-only facet callback")
}
const broadSavedFacetMap = { [broadFacetName]: savedFacetCallback }
// @ts-expect-error A saved broad string alias map cannot define checked facet rows.
void paidTotals.facet(broadSavedFacetMap)
const lookupAliasChoice: "buyers" | "matches" = Math.random() > 0.5 ? "buyers" : "matches"
const lookupAliasAlternatives = facetJoinBound.reportOrders.aggregate().lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: lookupAliasChoice,
})
type LookupAliasAlternativeRow = InferQueryRow<typeof lookupAliasAlternatives>
type LookupAliasAlternativeExpected =
  | {
      id: ObjectId
      customerId: string
      amount: number
      status: "open" | "paid"
      buyers: { id: ObjectId; code: string; displayName: string; profile?: { label: string } }[]
    }
  | {
      id: ObjectId
      customerId: string
      amount: number
      status: "open" | "paid"
      matches: { id: ObjectId; code: string; displayName: string; profile?: { label: string } }[]
    }
const lookupAliasAlternativesExact: Equal<
  LookupAliasAlternativeRow,
  LookupAliasAlternativeExpected
> = true
void lookupAliasAlternativesExact
const facetLookupAliasAlternatives = facetJoinBound.reportOrders.aggregate().facet({
  detail: (branch) =>
    branch.lookup({
      from: "shopCustomers",
      localField: "customerId",
      foreignField: "code",
      as: lookupAliasChoice,
    }),
})
type FacetLookupAliasAlternativeRow = InferQueryRow<typeof facetLookupAliasAlternatives>
const facetLookupAliasAlternativesExact: Equal<
  FacetLookupAliasAlternativeRow,
  { detail: LookupAliasAlternativeExpected[] }
> = true
void facetLookupAliasAlternativesExact
const paidReportRows = paidReport.toArray()
const paidReportRowsExact: Equal<
  Awaited<typeof paidReportRows>,
  {
    leaders: { customerId: string; total: number }[]
    summary: { _id: null; customers: number; revenue: number }[]
  }[]
> = true
void paidReportRowsExact
type PaidReportQueryRow = InferQueryRow<typeof paidReport>
const paidReportQueryRowExact: Equal<
  PaidReportQueryRow,
  {
    leaders: { customerId: string; total: number }[]
    summary: { _id: null; customers: number; revenue: number }[]
  }
> = true
void paidReportQueryRowExact
const composedFacet = facetJoinBound.reportOrders
  .aggregate()
  .group({ _id: "$customerId", total: { $sum: "$amount" } })
  .facet({
    leaders: (branch) =>
      branch
        .sort({ total: -1, _id: 1 })
        .limit(1)
        .lookup({ from: "shopCustomers", localField: "_id", foreignField: "code", as: "matches" })
        .unwind("$matches"),
    summary: (branch) =>
      branch.group({ _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } }),
  })
const joinedArrayFacet = facetJoinBound.reportOrders.aggregate().facet({
  leaders: (branch) =>
    branch
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .lookup({ from: "shopCustomers", localField: "_id", foreignField: "code", as: "matches" }),
})
type JoinedArrayFacetRow = InferQueryRow<typeof joinedArrayFacet>
const joinedArrayFacetExact: Equal<
  JoinedArrayFacetRow,
  {
    leaders: {
      _id: string
      total: number
      matches: { id: ObjectId; code: string; displayName: string; profile?: { label: string } }[]
    }[]
  }
> = true
void joinedArrayFacetExact
type ComposedFacetQueryRow = InferQueryRow<typeof composedFacet>
type ExpectedComposedFacetQueryRow = {
  leaders: {
    _id: string
    total: number
    matches: { id: ObjectId; code: string; displayName: string; profile?: { label: string } }
  }[]
  summary: { _id: null; customers: number; revenue: number }[]
}
const composedFacetRowExact: Equal<ComposedFacetQueryRow, ExpectedComposedFacetQueryRow> = true
void composedFacetRowExact
const preservingComposedFacet = facetJoinBound.reportOrders.aggregate().facet({
  leaders: (branch) =>
    branch
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .lookup({ from: "shopCustomers", localField: "_id", foreignField: "code", as: "matches" })
      .unwind("$matches", { preserveNullAndEmptyArrays: true }),
})
type PreservingComposedFacetRow = InferQueryRow<typeof preservingComposedFacet>
const preservingComposedFacetExact: Equal<
  PreservingComposedFacetRow,
  {
    leaders: {
      _id: string
      total: number
      matches?: { id: ObjectId; code: string; displayName: string; profile?: { label: string } }
    }[]
  }
> = true
void preservingComposedFacetExact
void facetJoinBound.reportOrders.aggregate().facet({
  rows: (branch) =>
    branch
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .lookup({ from: "shopCustomers", localField: "_id", foreignField: "code", as: "matches" })
      // @ts-expect-error A facet lookup cannot leave its originating database binding.
      .lookup({
        from: "outsideBinding",
        localField: "_id",
        foreignField: "code",
        as: "otherMatches",
      }),
})
void facetJoinBound.reportOrders.aggregate().facet({
  rows: (branch) =>
    branch
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .lookup({ from: "shopCustomers", localField: "_id", foreignField: "code", as: "matches" })
      .unwind("$matches")
      // @ts-expect-error Unwinding a joined row does not widen its originating binding.
      .lookup({
        from: "outsideBinding",
        localField: "_id",
        foreignField: "code",
        as: "otherMatches",
      }),
})
const mappedFacetRows = reportOrdersBound.aggregate().facet({
  rows: (branch) => branch.project({ id: 0, customerId: 1, amount: 1 }),
})
const mappedFacetRowsExact: Equal<
  InferQueryRow<typeof mappedFacetRows>,
  { rows: { customerId: string; amount: number }[] }
> = true
void mappedFacetRowsExact
const conditionalFacet = paidTotals.facet({
  rows: (branch) =>
    Math.random() > 0.5
      ? branch.project({ _id: 0, customerId: "$_id" })
      : branch.project({ _id: 0, total: 1 }),
})
const conditionalFacetExact: Equal<
  InferQueryRow<typeof conditionalFacet>,
  { rows: ({ customerId: string } | { total: number })[] }
> = true
void conditionalFacetExact
// @ts-expect-error Facet callbacks must return a staged branch, not the identity branch.
void paidTotals.facet({ rows: (branch) => branch })
// @ts-expect-error An executable parent query is not a staged descendant of the facet callback.
void paidTotals.facet({ rows: () => paidTotals })
// @ts-expect-error Facet callbacks must return a synchronous staged branch.
void paidTotals.facet({ rows: (branch) => Promise.resolve(branch.limit(1)) })
// @ts-expect-error Facet callbacks must return a staged branch, not a scalar.
void paidTotals.facet({ rows: () => 1 })
// @ts-expect-error Every possible facet callback result must be a staged branch.
void paidTotals.facet({ rows: (branch) => (Math.random() > 0.5 ? branch.limit(1) : 1) })
declare const broadFacetMap: Record<string, (...args: never[]) => unknown>
// @ts-expect-error A broad alias map cannot prove nonempty literal facet aliases and branch rows.
void paidTotals.facet(broadFacetMap)
const projectedFacet = paidReport.project({ leaders: 1 })
const projectedFacetExact: Equal<
  InferQueryRow<typeof projectedFacet>,
  { leaders: { customerId: string; total: number }[] }
> = true
void projectedFacetExact
// @ts-expect-error facet callbacks cannot consume their branch.
void paidTotals.facet({ leaders: (branch) => branch.toArray() })
void paidTotals.facet({
  leaders: (branch) => {
    // @ts-expect-error facet callback branches cannot nest another facet.
    return branch.facet({ nested: (nested) => nested.limit(1) })
  },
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
const qualifyingPaidTotals = paidTotals.match({ total: { $gte: 100 } })
const rankedPaidTotals = paidTotals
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
declare const zeroOrOne: 0 | 1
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
void paymentOrdersBound.updateOne({ customerId: "c1" }, { $set: { status: "paid" } })
void paymentOrdersBound.updateMany({}, { $set: { status: "paid" } })
const deleteOneCount: Equal<Awaited<ReturnType<typeof paymentOrdersBound.deleteOne>>, number> = true
const deleteManyCount: Equal<
  Awaited<ReturnType<typeof paymentOrdersBound.deleteMany>>,
  number
> = true
void deleteOneCount
void deleteManyCount
void paymentOrdersBound.deleteOne({ customerId: "c1" }, { session: readSession })
void paymentOrdersBound.deleteMany({}, { session: readSession })
// @ts-expect-error deleteOne requires a visibly non-empty filter.
void paymentOrdersBound.deleteOne({})
// @ts-expect-error Explicit undefined is not omission in a partial update.
void paymentOrdersBound.updateOne({ customerId: "c1" }, { $set: { status: undefined } })
// @ts-expect-error Every update needs a non-empty operator.
void paymentOrdersBound.updateOne({ customerId: "c1" }, {})
// @ts-expect-error Every update operator needs at least one path.
void paymentOrdersBound.updateOne({ customerId: "c1" }, { $set: {} })
// @ts-expect-error updateOne requires a visibly non-empty filter.
void paymentOrdersBound.updateOne({}, { $set: { status: "paid" } })
// @ts-expect-error Payment updates require a filter.
void db.shopOrders.updateOne()
// @ts-expect-error Required fields cannot be unset.
void db.shopOrders.updateOne({ customerId: "c1" }, { $unset: { amount: 1 } })
// @ts-expect-error The immutable root ID cannot be changed.
void db.shopOrders.updateOne({ customerId: "c1" }, { $set: { id: new ObjectId() } })
// @ts-expect-error Increment values must match numeric field types.
void db.shopOrders.updateOne({ customerId: "c1" }, { $inc: { amount: "1" } })
const partialUpdateShape = collection("partial-update-shape", {
  id: objectId("_id"),
  amount: number(),
  amountDecimal: decimal128(),
  nullableAmount: number().nullable(),
  optionalAmount: number().optional(),
  note: string().optional().default("new"),
  box: object({
    id: objectId("_id"),
    innerCode: string("inner_code"),
    count: number(),
    optionalLabel: string().optional(),
  }),
  maybeBox: object({ label: string() }).nullable(),
  optionalBox: object({ label: string() }).optional(),
  shipping: object({
    postalCode: string(),
    labels: array("label_list", string()),
    details: object({ label: string() }).optional(),
  })
    .nullable()
    .optional(),
  guardedBox: object({
    label: string(),
    count: number(),
    optionalLabel: string().optional(),
  })
    .nullable()
    .optional(),
  tags: array(oneOf(["sale", "paid"])),
  addresses: array(object({ postalCode: string("postal_code") })),
  nullableNote: string().nullable(),
})
const partialUpdateBound = mongoshape(nativeDb, {
  schema: { partialUpdateShape },
}).partialUpdateShape
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $set: { "box.innerCode": "x" } },
  { session: readSession },
)
void partialUpdateBound.updateOne(
  { guardedBox: { $hasValue: true } },
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateMany(
  { $and: [{ amount: 1 }, { guardedBox: { $ne: null } }] },
  { $inc: { "guardedBox.count": 1 }, $unset: { "guardedBox.optionalLabel": 1 } },
)
const savedGuardedFilter = { guardedBox: { $hasValue: true } } as const
void partialUpdateBound.updateOne(savedGuardedFilter, { $set: { "guardedBox.label": "x" } })
const makeGuardedFilter = () => ({ guardedBox: { $hasValue: true } }) as const
void partialUpdateBound.updateMany(makeGuardedFilter(), { $set: { "guardedBox.label": "x" } })
void partialUpdateBound.updateOne(
  {
    optionalBox: {
      // @ts-expect-error `$ne: null` only guards a nullable parent, not an optional-only parent.
      $ne: null,
    },
  },
  { $set: { "optionalBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  // @ts-expect-error Every optional ancestor needs its own parent condition.
  { $set: { "shipping.details.label": "x" } },
)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  // @ts-expect-error An adequate parent guard does not change postalCode's string type.
  { $set: { "shipping.postalCode": 11527 } },
)
const unionInsideGuard = {
  guardedBox: { $hasValue: true } as { $hasValue: true } | { $ne: null },
}
void partialUpdateBound.updateOne(unionInsideGuard, { $set: { "guardedBox.label": "x" } })
const mutuallyExclusiveSetMaps: {
  $set: { guardedBox: { label: string; count: number } } | { "guardedBox.label": string }
} = { $set: { "guardedBox.label": "x" } }
void partialUpdateBound.updateOne({ guardedBox: { $hasValue: true } }, mutuallyExclusiveSetMaps)
const conditionalAndGuard = {
  $and: [
    { amount: 1 },
    Math.random() > 0.5 ? ({ guardedBox: { $hasValue: true } } as const) : ({ amount: 2 } as const),
  ],
} as const
// @ts-expect-error A possibly absent guard inside $and is not unconditional.
void partialUpdateBound.updateOne(conditionalAndGuard, { $set: { "guardedBox.label": "x" } })
void partialUpdateBound.updateOne(
  {
    $and: [
      { amount: 1 },
      Math.random() > 0.5
        ? ({ guardedBox: { $hasValue: true } } as const)
        : ({ amount: 2 } as const),
      { guardedBox: { $hasValue: true } },
    ],
  },
  { $set: { "guardedBox.label": "x" } },
)
const nestedSetAlternative = {
  $set: { "guardedBox.label": "x" } as { "guardedBox.label": string } | { note: string },
}
// @ts-expect-error Every possible $set map must be checked for nested guards.
void partialUpdateBound.updateOne({ amount: 1 }, nestedSetAlternative)
// @ts-expect-error A nested update requires a parent guard.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "guardedBox.label": "x" } })
void partialUpdateBound.updateOne(
  { guardedBox: { $exists: true } },
  // @ts-expect-error A nullable parent needs $hasValue: true or $ne: null.
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  // @ts-expect-error A widened guard cannot establish a nested update precondition.
  { guardedBox: { $hasValue: true as boolean } },
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  { $or: [{ guardedBox: { $hasValue: true } }, { amount: 1 }] },
  // @ts-expect-error Guards inside OR do not constrain every possible match.
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  { $and: [{ amount: 1 }, { $or: [{ guardedBox: { $hasValue: true } }, { amount: 2 }] }] },
  // @ts-expect-error A conditional guard inside AND is not unconditional.
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  { $or: [{ guardedBox: { $hasValue: true } }, { guardedBox: { $hasValue: true } }] },
  // @ts-expect-error Repeating a parent guard only inside every OR branch is not sufficient.
  { $set: { "guardedBox.label": "x" } },
)
const makeConditionalGuard = () =>
  Math.random() > 0.5 ? ({ guardedBox: { $hasValue: true } } as const) : ({ amount: 1 } as const)
void partialUpdateBound.updateMany(
  makeConditionalGuard(),
  // @ts-expect-error Every possible function-returned filter needs the guard.
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "box.id": new ObjectId() } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $set: { box: { id: new ObjectId(), innerCode: "complete", count: 2 } } },
)
// @ts-expect-error A whole embedded value must contain its required fields.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { box: {} } })
void partialUpdateBound.updateMany(
  {},
  {
    $set: {
      tags: ["sale"],
      addresses: [{ postalCode: "10558" }],
      nullableNote: null,
    },
    $unset: { note: 1 },
    $inc: { amount: 2 },
  },
)
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { tags: "sale" } })
const conditionalPushUpdate: { $push: { tags: "sale" } } | { $set: { amount: 2 } } =
  Math.random() > 0.5 ? { $push: { tags: "sale" } } : { $set: { amount: 2 } }
void partialUpdateBound.updateOne({ amount: 1 }, conditionalPushUpdate)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  { $push: { "shipping.labels": "fragile" } },
)
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { tags: "sale" } })
const conditionalAddToSetUpdate: { $addToSet: { tags: "sale" } } | { $set: { amount: 2 } } =
  Math.random() > 0.5 ? { $addToSet: { tags: "sale" } } : { $set: { amount: 2 } }
void partialUpdateBound.updateMany({ amount: 1 }, conditionalAddToSetUpdate)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  { $addToSet: { "shipping.labels": "fragile" } },
)
// @ts-expect-error Add-to-set values must match the array element type.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { tags: 1 } })
// @ts-expect-error Add-to-set values must preserve array element choices.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { tags: "other" } })
// @ts-expect-error Array fields cannot be add-to-set scalar targets.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { amount: 1 } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error A path cannot be pushed and add-to-set in one update.
  { $push: { tags: "sale" }, $addToSet: { tags: "sale" } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error A path cannot be set and add-to-set in one update.
  { $set: { tags: ["sale"] }, $addToSet: { tags: "sale" } },
)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  // @ts-expect-error A parent and its child cannot be updated together.
  { $set: { shipping: { postalCode: "x", labels: [] } }, $addToSet: { "shipping.labels": "x" } },
)
// @ts-expect-error Dotted add-to-set targets require an unconditional parent guard.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { "shipping.labels": "x" } })
// @ts-expect-error Push values must match the array element type.
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { tags: 1 } })
// @ts-expect-error Push values must preserve array element choices.
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { tags: "other" } })
// @ts-expect-error Array fields cannot be pushed as a scalar target.
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { amount: 1 } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error A path cannot be pushed and set in the same update.
  { $push: { tags: "sale" }, $set: { tags: ["sale"] } },
)
// @ts-expect-error Dotted push targets require an unconditional parent guard.
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { "shipping.labels": "fragile" } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $unset: { "box.optionalLabel": 1 }, $inc: { "box.count": 1 } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error Parent and child update paths overlap.
  { $set: { box: { innerCode: "x", count: 1 }, "box.innerCode": "y" } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error Paths repeated across operators are rejected.
  { $set: { "box.count": 2 }, $inc: { "box.count": 1 } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $inc: { amountDecimal: Decimal128.fromString("1.5") } },
)
// @ts-expect-error Nested updates cannot cross nullable parents.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "maybeBox.label": "x" } })
// @ts-expect-error Nested updates cannot cross optional parents.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "optionalBox.label": "x" } })
// @ts-expect-error Whole array element paths are unsupported.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "tags.0": "x" } })
// @ts-expect-error Required numeric fields cannot be unset.
void partialUpdateBound.updateOne({ amount: 1 }, { $unset: { amount: 1 } })
// @ts-expect-error Nullable numeric fields cannot be incremented.
void partialUpdateBound.updateOne({ amount: 1 }, { $inc: { amountDecimal: null } })
// @ts-expect-error Nullable numeric fields cannot be incremented.
void partialUpdateBound.updateOne({ amount: 1 }, { $inc: { nullableAmount: 1 } })
// @ts-expect-error Optional numeric fields cannot be incremented.
void partialUpdateBound.updateOne({ amount: 1 }, { $inc: { optionalAmount: 1 } })
const savedUpdate = { $set: { status: "paid", statuz: "paid" } } as const
// @ts-expect-error Saved updates reject extra keys at the consuming call.
void paymentOrdersBound.updateOne({ customerId: "c1" }, savedUpdate)
const makeUpdate = () => ({ $set: { status: "paid", statuz: "paid" } }) as const
// @ts-expect-error Function-returned updates reject extra keys at the consuming call.
void paymentOrdersBound.updateOne({ customerId: "c1" }, makeUpdate())
const savedFilter = { status: "paid", statuz: "paid" } as const
// @ts-expect-error Saved filters reject extra keys at the consuming call.
void paymentOrdersBound.updateMany(savedFilter, { $set: { status: "paid" } })
const makeFilter = () => ({ status: "paid", statuz: "paid" }) as const
// @ts-expect-error Function-returned filters reject extra keys at the consuming call.
void paymentOrdersBound.updateMany(makeFilter(), { $set: { status: "paid" } })
const updateAlternatives =
  Math.random() > 0.5
    ? ({ $set: { status: "paid" } } as const)
    : ({ $set: { status: "paid", statuz: "paid" } } as const)
// @ts-expect-error Every visible update alternative must be valid.
void paymentOrdersBound.updateMany({ customerId: "c1" }, updateAlternatives)
const validUpdateAlternatives =
  Math.random() > 0.5 ? ({ $set: { amount: 1 } } as const) : ({ $inc: { amount: 1 } } as const)
void partialUpdateBound.updateMany({}, validUpdateAlternatives)
declare const readSession: ClientSession
const schemaKeys: Equal<keyof typeof db, "shopOrders"> = true
void schemaKeys
// @ts-expect-error Only the bound schema key is present.
void db.orders
const row = await db.shopOrders.findOne({ id: new ObjectId() })
type Expected = { id: ObjectId; customerId: string; amount: number }
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
const exact: Equal<typeof row, Expected | null> = true
void exact
const fullFindWithEmptyOptions = db.shopOrders.find({}, {}).toArray()
const fullFindEmptyOptionsExact: Equal<Awaited<typeof fullFindWithEmptyOptions>, Expected[]> = true
void fullFindEmptyOptionsExact
const fullFindOneWithEmptyOptions = await db.shopOrders.findOne({}, {})
const fullFindOneEmptyOptionsExact: Equal<typeof fullFindOneWithEmptyOptions, Expected | null> =
  true
void fullFindOneEmptyOptionsExact
const matchingCount = await db.shopOrders.countDocuments(
  { customerId: "c1" },
  { session: readSession },
)
const matchingCountExact: Equal<typeof matchingCount, number> = true
void matchingCountExact
const uniqueCustomers = await db.shopOrders.distinct(
  "customerId",
  { amount: { $gte: 45 } },
  { session: readSession },
)
const uniqueCustomersExact: Equal<typeof uniqueCustomers, string[]> = true
void uniqueCustomersExact
const distinctAddress = collection("distinct-address", {
  id: objectId("_id"),
  shipping: object({
    postalCode: string("postal_code"),
    nullablePostalCode: string("postal_code_nullable").nullable().optional(),
  })
    .nullable()
    .optional(),
  orderCode: string(),
  addresses: array(object({ postalCode: string("postal_code") })),
  tags: array(string()),
})
const distinctAddressBound = mongoshape(nativeDb, { schema: { distinctAddress } }).distinctAddress
const uniquePostalCodes = await distinctAddressBound.distinct("shipping.postalCode", {})
const uniquePostalCodesExact: Equal<typeof uniquePostalCodes, string[]> = true
void uniquePostalCodesExact
const nullablePostalCodes = await distinctAddressBound.distinct("shipping.nullablePostalCode", {})
const nullablePostalCodesExact: Equal<typeof nullablePostalCodes, (string | null)[]> = true
void nullablePostalCodesExact
const mixedDistinctPath = Math.random() > 0.5 ? "orderCode" : "shipping.nullablePostalCode"
const mixedDistinctValues = await distinctAddressBound.distinct(mixedDistinctPath, {})
const mixedDistinctExact: Equal<typeof mixedDistinctValues, string[] | (string | null)[]> = true
void mixedDistinctExact
const postalOrCountPath = Math.random() > 0.5 ? "shipping.nullablePostalCode" : "tags"
// @ts-expect-error Arrays are rejected even when another union member is a scalar path.
void distinctAddressBound.distinct(postalOrCountPath, {})
// @ts-expect-error Distinct only accepts scalar application paths.
void distinctAddressBound.distinct("shipping", {})
// @ts-expect-error Distinct cannot target an array.
void distinctAddressBound.distinct("tags", {})
// @ts-expect-error Paths cannot cross arrays.
void distinctAddressBound.distinct("addresses.postalCode", {})
// @ts-expect-error Count options do not accept paging.
void db.shopOrders.countDocuments({}, { skip: 1 })
// @ts-expect-error Every count filter alternative must retain key validation.
void db.shopOrders.countDocuments({ typo: true })
// @ts-expect-error Count filters validate scalar values.
void db.shopOrders.countDocuments({ customerId: 42 })
// @ts-expect-error Count filters validate nested scalar values.
void distinctAddressBound.countDocuments({ "shipping.postalCode": 42 })
// @ts-expect-error Count requires a filter object.
void db.shopOrders.countDocuments(42)
declare const invalidCountFilter: { customerId: string } | { typo: true }
// @ts-expect-error Every saved count filter alternative must retain key validation.
void db.shopOrders.countDocuments(invalidCountFilter)
declare const validCountFilter: { customerId: string } | { amount: number }
void db.shopOrders.countDocuments(validCountFilter)
declare const invalidDistinctFilter: { customerId: string } | { typo: true }
// @ts-expect-error Every saved distinct filter alternative must retain key validation.
void db.shopOrders.distinct("customerId", invalidDistinctFilter)
// @ts-expect-error Distinct filters validate scalar values.
void db.shopOrders.distinct("customerId", { customerId: 42 })
// @ts-expect-error Distinct requires a filter object.
void db.shopOrders.distinct("customerId", 42)
declare const validDistinctFilter: { customerId: string } | { amount: number }
void db.shopOrders.distinct("customerId", validDistinctFilter)
// @ts-expect-error Distinct options do not accept projection.
void db.shopOrders.distinct("customerId", {}, { projection: { customerId: 1 } })
// @ts-expect-error Distinct options do not accept paging.
void db.shopOrders.distinct("customerId", {}, { limit: 1 })
// @ts-expect-error Distinct filters reject unknown fields.
void db.shopOrders.distinct("customerId", { typo: true })
// @ts-expect-error Distinct paths use application names.
void db.shopOrders.distinct("customer_id", {})
const projectedSortedRows = db.shopOrders
  .find({}, { projection: { id: 0, customerId: 1 }, sort: { amount: -1, id: 1 } })
  .toArray()
const projectedSortedRowsExact: Equal<
  Awaited<typeof projectedSortedRows>,
  { customerId: string }[]
> = true
void projectedSortedRowsExact
for await (const sortedRow of db.shopOrders.find(
  {},
  { projection: { id: 0, customerId: 1 }, sort: { amount: -1, id: 1 } },
)) {
  const sortedRowExact: Equal<typeof sortedRow, { customerId: string }> = true
  void sortedRowExact
  // @ts-expect-error Sort keys remain absent from sorted projected rows.
  void sortedRow.amount
}
const sortedFirst = await db.shopOrders.findOne(
  {},
  { projection: { id: 0, amount: 1 }, sort: { id: 1 } },
)
const sortedFirstExact: Equal<typeof sortedFirst, { amount: number } | null> = true
void sortedFirstExact
const pagedCustomerRows = db.shopOrders
  .find({}, { projection: { id: 0, customerId: 1 }, sort: { amount: -1 }, skip: 2, limit: 5 })
  .toArray()
const pagedCustomerRowsExact: Equal<
  Awaited<typeof pagedCustomerRows>,
  { customerId: string }[]
> = true
void pagedCustomerRowsExact
const sortableAddress = collection("sortable-address", {
  id: objectId("_id"),
  amount: number(),
  shipping: object({ postalCode: string("postal_code") }),
  tags: array(string()),
})
const sortableAddressBound = mongoshape(nativeDb, { schema: { sortableAddress } }).sortableAddress
void sortableAddressBound.find({}, { sort: { "shipping.postalCode": -1 } })
// @ts-expect-error Sort fields do not become part of a projected row.
void (await projectedSortedRows)[0]?.amount
// @ts-expect-error Embedded documents cannot be sorted as scalar fields.
void sortableAddressBound.find({}, { sort: { shipping: 1 } })
// @ts-expect-error Array fields cannot be sorted as scalar fields.
void sortableAddressBound.find({}, { sort: { tags: 1 } })
// @ts-expect-error Sort directions are literal 1 or -1.
void db.shopOrders.find({}, { sort: { amount: 0 } })
// @ts-expect-error Sorting requires at least one path.
void db.shopOrders.find({}, { sort: {} })
// @ts-expect-error Sort directions are literal 1 or -1.
void db.shopOrders.findOne({}, { sort: { amount: 0 } })
declare const savedSortAlternatives: { amount: 1 } | { amount: -1; typo: 1 }
// @ts-expect-error Every saved sort alternative must have only declared keys.
void db.shopOrders.find({}, { sort: savedSortAlternatives })
declare const returnedSortAlternatives: () => { amount: 1 } | { amount: 1; typo: -1 }
// @ts-expect-error Every returned sort alternative must have only declared keys.
void db.shopOrders.findOne({}, { sort: returnedSortAlternatives() })
declare const savedOptionAlternatives: { sort: { amount: 1 } } | { sort: { amount: -1; typo: 1 } }
// @ts-expect-error Every options alternative must retain sort key validation.
void db.shopOrders.find({}, savedOptionAlternatives)
declare const savedDirectionAlternatives: { amount: 1 } | { amount: 0 }
// @ts-expect-error Every sort alternative must use a supported direction.
void db.shopOrders.find({}, { sort: savedDirectionAlternatives })
const validSortAlternatives: { amount: 1; id: -1 } | { amount: -1; id: 1 } =
  Math.random() > 0.5 ? { amount: 1, id: -1 } : { amount: -1, id: 1 }
void db.shopOrders.findOne({}, { sort: validSortAlternatives })
const returnedDisjointSort = (field: "amount" | "id") =>
  field === "amount" ? { amount: 1 as const } : { id: -1 as const }
void db.shopOrders.find({}, { sort: returnedDisjointSort(Math.random() ? "amount" : "id") })
// @ts-expect-error Negative literal skip is rejected statically.
void db.shopOrders.find({}, { skip: -1 })
// @ts-expect-error Fractional literal skip is rejected statically.
void db.shopOrders.find({}, { skip: 1.5 })
// @ts-expect-error Scientific notation can represent a fractional page size.
void db.shopOrders.find({}, { skip: 1e-7 })
// @ts-expect-error Zero limit is rejected statically.
void db.shopOrders.find({}, { limit: 0 })
// @ts-expect-error Fractional literal limit is rejected statically.
void db.shopOrders.find({}, { limit: 1.5 })
void db.shopOrders.find({}, { skip: 0 })
declare const dynamicSkip: number
void db.shopOrders.find({}, { skip: dynamicSkip })
const optionalPageOptions: { skip?: number; limit?: number } = {}
void db.shopOrders.find({}, optionalPageOptions)
const optionalSortOption: { sort?: { amount: 1 } } = {}
void db.shopOrders.find({}, optionalSortOption)
// @ts-expect-error findOne does not support paging options.
void db.shopOrders.findOne({}, { skip: 0 })
declare const savedPageAlternatives: { limit: 1 } | { limit: 0 }
// @ts-expect-error Every page option alternative must have a positive limit.
void db.shopOrders.find({}, savedPageAlternatives)
declare const optionalSort: { sort: { amount?: 1 } }
// @ts-expect-error A sort with no required path may be empty.
void db.shopOrders.find({}, optionalSort)
const fullFindWithSession = db.shopOrders.find({}, { session: readSession }).toArray()
const fullFindSessionExact: Equal<Awaited<typeof fullFindWithSession>, Expected[]> = true
void fullFindSessionExact
const fullFindOneWithSession = await db.shopOrders.findOne({}, { session: readSession })
const fullFindOneSessionExact: Equal<typeof fullFindOneWithSession, Expected | null> = true
void fullFindOneSessionExact
void db.shopOrders.insertOne({ customerId: "c1", amount: 1 }, {})
void db.shopOrders.insertOne({ customerId: "c1", amount: 1 }, { session: readSession })
// @ts-expect-error Insert input still requires the declared non-default fields.
void db.shopOrders.insertOne({}, {})
const customerProjection = { id: 0, customerId: 1 } as const
const projectedCustomers = db.shopOrders.find({}, { projection: customerProjection }).toArray()
type ProjectedCustomerRows = Awaited<typeof projectedCustomers>
const projectedCustomerExact: Equal<ProjectedCustomerRows, { customerId: string }[]> = true
void projectedCustomerExact
const idOnlyProjection = await db.shopOrders.findOne({}, { projection: { id: 1 } })
const idOnlyExact: Equal<typeof idOnlyProjection, { id: ObjectId } | null> = true
void idOnlyExact
// @ts-expect-error An ID-only inclusion does not expose customer fields.
void idOnlyProjection?.customerId
// @ts-expect-error The excluded ID is not in the projected document.
void (await projectedCustomers)[0]!.id
// @ts-expect-error Amount is not in the customer projection.
void (await projectedCustomers)[0]!.amount
const amountProjection = { id: 0, amount: 1 } as const
const projectedAmount = await db.shopOrders.findOne({}, { projection: amountProjection })
const projectedAmountExact: Equal<typeof projectedAmount, { amount: number } | null> = true
void projectedAmountExact
const omitAmountProjection = { amount: 0 } as const
const withoutAmount = await db.shopOrders.findOne({}, { projection: omitAmountProjection })
const withoutAmountExact: Equal<typeof withoutAmount, { id: ObjectId; customerId: string } | null> =
  true
void withoutAmountExact
// @ts-expect-error An empty projection is not a full read.
void db.shopOrders.find({}, { projection: {} })
const customerOrAmount = (field: "customerId" | "amount") =>
  field === "customerId" ? ({ id: 0, customerId: 1 } as const) : ({ id: 0, amount: 1 } as const)
const choice = customerOrAmount("amount")
const choiceRows = db.shopOrders.find({}, { projection: choice }).toArray()
type ChoiceRow = Awaited<typeof choiceRows>[number]
const choiceUnionExact: Equal<ChoiceRow, { customerId: string } | { amount: number }> = true
void choiceUnionExact
const selectOne = (field: "customerId" | "amount") =>
  field === "customerId"
    ? ({ id: 0, customerId: 1 } satisfies Partial<Record<keyof Expected, 0 | 1>>)
    : ({ id: 0, amount: 1 } satisfies Partial<Record<keyof Expected, 0 | 1>>)
const nullableChoice = await db.shopOrders.findOne({}, { projection: selectOne("customerId") })
const nullableChoiceExact: Equal<
  typeof nullableChoice,
  { customerId: string } | { amount: number } | null
> = true
void nullableChoiceExact
if (nullableChoice !== null) {
  if ("amount" in nullableChoice) nullableChoice.amount.toFixed(2)
  else nullableChoice.customerId.toUpperCase()
}
for await (const choiceRow of db.shopOrders.find({}, { projection: choice })) {
  const rowHasSupportedShape: Equal<typeof choiceRow, { customerId: string } | { amount: number }> =
    true
  void rowHasSupportedShape
}
for (const choiceRow of await choiceRows) {
  // @ts-expect-error A function exposes both choices, even with one literal call.
  choiceRow.amount.toFixed(2)
  if ("amount" in choiceRow) choiceRow.amount.toFixed(2)
  else choiceRow.customerId.toUpperCase()
}
const broadProjection: Partial<Record<keyof Expected, 0 | 1>> = { customerId: 1 }
// @ts-expect-error Broad projection annotations erase the selected keys.
void db.shopOrders.find({}, { projection: broadProjection })
const optionalProjection: { projection?: { customerId: 1 } } = {}
// @ts-expect-error An optional projected shape cannot safely infer a full or projected row.
void db.shopOrders.find({}, optionalProjection)
const fullOrProjected = (includeCustomer: boolean) =>
  includeCustomer ? ({ projection: { id: 0, customerId: 1 } } as const) : {}
const fullOrProjectedRows = db.shopOrders.find({}, fullOrProjected(true)).toArray()
type FullOrProjectedRow = Awaited<typeof fullOrProjectedRows>[number]
const fullOrProjectedExact: Equal<FullOrProjectedRow, Expected | { customerId: string }> = true
void fullOrProjectedExact
// @ts-expect-error Access requires narrowing across the full and projected alternatives.
void (await fullOrProjectedRows)[0]!.amount
const mixedReadChoices = (includeCustomer: boolean): { projection?: { customerId: 1 } } =>
  includeCustomer ? { projection: { customerId: 1 } } : {}
declare const dynamicReadChoice: boolean
// @ts-expect-error An inferred optional projection loses a complete alternatives boundary.
void db.shopOrders.find({}, mixedReadChoices(dynamicReadChoice))
const widenedProjection = { customerId: 1 as number }
// @ts-expect-error Projection flags must stay literal 0 or 1.
void db.shopOrders.find({}, { projection: widenedProjection })
declare const optionalProjectionFlag: { id: 0; customerId?: 1 }
// @ts-expect-error A possibly absent projection flag cannot infer a safe selected shape.
void db.shopOrders.find({}, { projection: optionalProjectionFlag })
declare const widenedIdProjection: { id: 0 | 1; customerId: 1 }
// @ts-expect-error A widened ID flag cannot imply that the ID is present.
void db.shopOrders.find({}, { projection: widenedIdProjection })
// @ts-expect-error Extra projection keys are rejected.
void db.shopOrders.find({}, { projection: { customerId: 1, typo: 1 } })
// @ts-expect-error Mixed inclusion and exclusion modes are rejected.
void db.shopOrders.find({}, { projection: { customerId: 1, amount: 0 } })
const computedProjection = (field: "customerId" | "amount") => ({
  id: 0 as const,
  [field]: 1 as const,
})
// @ts-expect-error Computed projection keys do not preserve a safe result shape.
void db.shopOrders.find({}, { projection: computedProjection("customerId") })
declare const savedChoice: { customerId: 1 } | { customerId: 1; typo: 1 }
// @ts-expect-error Extra keys in a structurally overlapping saved branch are rejected.
void db.shopOrders.find({}, { projection: savedChoice })
const returnSavedChoice = (): typeof savedChoice => savedChoice
// @ts-expect-error Extra keys in a structurally overlapping returned branch are rejected.
void db.shopOrders.find({}, { projection: returnSavedChoice() })
const branchProjection = (includeExtra: boolean) =>
  includeExtra ? ({ id: 0, amount: 1 } as const) : ({ id: 0, customerId: 1, typo: 1 } as const)
// @ts-expect-error Every saved projection branch is checked for undeclared keys.
void db.shopOrders.find({}, { projection: branchProjection(true) })
const projectionOrders = collection("projection-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  shipping: object("shipping_address", { postalCode: string("postal_code") })
    .nullable()
    .optional(),
  tags: array(string()),
})
const projectionDb = mongoshape(nativeDb, { schema: { projectionOrders } }).projectionOrders
void projectionDb.aggregate().sort({ "shipping.postalCode": -1 })
// @ts-expect-error Sort accepts scalar paths and rejects whole documents.
void projectionDb.aggregate().sort({ shipping: 1 })
const wholeAddress = projectionDb.find({}, { projection: { id: 0, shipping: 1 } }).toArray()
type WholeAddressRow = Awaited<typeof wholeAddress>[number]
const wholeAddressExact: Equal<WholeAddressRow, { shipping?: { postalCode: string } | null }> = true
void wholeAddressExact
const postalOnly = await projectionDb.findOne(
  {},
  { projection: { id: 0, "shipping.postalCode": 1 } },
)
const postalOnlyExact: Equal<typeof postalOnly, { shipping?: { postalCode: string } } | null> = true
void postalOnlyExact
const wholeTags = await projectionDb.find({}, { projection: { id: 0, tags: 1 } }).toArray()
const wholeTagsExact: Equal<typeof wholeTags, { tags: string[] }[]> = true
void wholeTagsExact
const nestedExcluded = await projectionDb
  .find({}, { projection: { "shipping.postalCode": 0 } })
  .toArray()
const nestedExcludedExact: Equal<
  (typeof nestedExcluded)[number],
  { id: ObjectId; customerId: string; amount: number; shipping?: {} | null; tags: string[] }
> = true
void nestedExcludedExact
// @ts-expect-error A nested exclusion removes the selected leaf from the row type.
void nestedExcluded[0]!.shipping?.postalCode
const deepProjectionOrders = collection("deep-projection-orders", {
  key: objectId("_id"),
  postalCode: string().optional(),
  details: object("details", {
    postalCode: string("postal_code").optional(),
    region: object("region", {
      _id: objectId(),
      code: string("region_code"),
      label: string("region_label"),
    })
      .nullable()
      .optional(),
    note: string().optional(),
  })
    .nullable()
    .optional(),
})
const deepProjectionDb = mongoshape(nativeDb, {
  schema: { deepProjectionOrders },
}).deepProjectionOrders
const deepIncludedRows = await deepProjectionDb
  .find({}, { projection: { key: 0, "details.region.code": 1 } })
  .toArray()
const deepIncludedExact: Equal<
  (typeof deepIncludedRows)[number],
  { details?: { region?: { code: string } } }
> = true
void deepIncludedExact
// @ts-expect-error Embedded IDs are not implicitly retained in nested inclusion projections.
void deepIncludedRows[0]!.details?.region?._id
const siblingAndNestedRows = await deepProjectionDb
  .find({}, { projection: { postalCode: 1, "details.region.code": 1 } })
  .toArray()
const siblingAndNestedExact: Equal<
  (typeof siblingAndNestedRows)[number],
  { key: ObjectId; postalCode?: string; details?: { region?: { code: string } } }
> = true
void siblingAndNestedExact
const similarlyNamedPaths = await deepProjectionDb
  .find({}, { projection: { postalCode: 1, "details.postalCode": 1 } })
  .toArray()
const similarlyNamedPathsExact: Equal<
  (typeof similarlyNamedPaths)[number],
  { key: ObjectId; postalCode?: string; details?: { postalCode?: string } }
> = true
void similarlyNamedPathsExact
const deepExcludedRows = await deepProjectionDb
  .find({}, { projection: { "details.region.code": 0 } })
  .toArray()
const deepExcludedExact: Equal<
  (typeof deepExcludedRows)[number],
  {
    key: ObjectId
    postalCode?: string
    details?: {
      postalCode?: string
      region?: { _id: ObjectId; label: string } | null
      note?: string
    } | null
  }
> = true
void deepExcludedExact
const requiredProjectionOrders = collection("projection-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  shipping: object("shipping_address", { postalCode: string("postal_code") }).nullable(),
  tags: array(string()),
})
const requiredProjectionDb = mongoshape(nativeDb, {
  schema: { requiredProjectionOrders },
}).requiredProjectionOrders
const requiredPostalOnly = await requiredProjectionDb.findOne(
  {},
  { projection: { id: 0, "shipping.postalCode": 1 } },
)
const requiredPostalOnlyExact: Equal<
  typeof requiredPostalOnly,
  { shipping?: { postalCode: string } } | null
> = true
void requiredPostalOnlyExact
const aliasIdOrders = collection("alias-id-orders", {
  key: objectId("_id"),
  label: string("label_text"),
})
const aliasIdDb = mongoshape(nativeDb, { schema: { aliasIdOrders } }).aliasIdOrders
const aliasIdRows = await aliasIdDb.find({}, { projection: { label: 1 } }).toArray()
const aliasIdExact: Equal<typeof aliasIdRows, { key: ObjectId; label: string }[]> = true
void aliasIdExact
const aliasIdExclusion = aliasIdDb.find({}, { projection: { key: 1, label: 0 } })
const aliasIdExclusionExact: Equal<
  Awaited<ReturnType<typeof aliasIdExclusion.toArray>>[number],
  { key: ObjectId }
> = true
void aliasIdExclusionExact
const separateIdOrders = collection("separate-id-orders", {
  key: objectId("_id"),
  id: string(),
  label: string(),
})
const separateIdDb = mongoshape(nativeDb, { schema: { separateIdOrders } }).separateIdOrders
const separateIdRows = separateIdDb.find({}, { projection: { key: 1, label: 0 } }).toArray()
const separateIdExact: Equal<
  Awaited<typeof separateIdRows>[number],
  { key: ObjectId; id: string }
> = true
void separateIdExact
// @ts-expect-error An ordinary application id is not the root MongoDB _id.
void separateIdDb.find({}, { projection: { id: 1, label: 0 } })
// @ts-expect-error An empty projection is not a full read.
void db.shopOrders.find({}, { projection: {} })
for await (const postalRow of projectionDb.find(
  {},
  { projection: { id: 0, "shipping.postalCode": 1 } },
)) {
  const postalRowExact: Equal<typeof postalRow, { shipping?: { postalCode: string } }> = true
  void postalRowExact
}
// @ts-expect-error Whole address and a child path overlap.
void projectionDb.find({}, { projection: { shipping: 1, "shipping.postalCode": 1 } })
// @ts-expect-error Arrays can only be included or excluded whole.
void projectionDb.find({}, { projection: { "tags.0": 1 } })
// @ts-expect-error The result may be null before narrowing.
void row.id
if (row === null) throw new Error("unreachable")
const requiredId: ObjectId = row.id
void requiredId
// @ts-expect-error The result uses the application id spelling.
void row._id
// @ts-expect-error Stored _id is not an application filter key for mapped id.
void db.shopOrders.findOne({ _id: new ObjectId() })
const nativeIdOrders = collection("native-ids", {
  _id: objectId(),
  customerId: string(),
  amount: number(),
})
const nativeIdDb = mongoshape(nativeDb, { schema: { nativeIdOrders } })
const nativeIdRow = await nativeIdDb.nativeIdOrders.findOne({ _id: new ObjectId() })
type NativeIdExpected = { _id: ObjectId; customerId: string; amount: number }
const nativeIdExact: Equal<typeof nativeIdRow, NativeIdExpected | null> = true
void nativeIdExact
const filterOrders = collection("filter-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]),
  placedAt: date(),
  note: string().nullable(),
  price: decimal128(),
  enabled: boolean(),
})
const filterDb = mongoshape(nativeDb, { schema: { orders: filterOrders } }).orders
const mutableCustomerIds: string[] = ["c1", "c2"]
void filterDb.find({ customerId: { $in: mutableCustomerIds } })
const savedCustomer = (customerId: string) => ({ customerId })
const paidFilter = () =>
  ({ status: "paid" }) satisfies Partial<InferCollectionSelect<typeof filterOrders>>
const returnedCustomer = () => ({ customerId: "c2", status: "paid" }) as const
void filterDb.find(savedCustomer("c1"))
void filterDb.find(paidFilter())
void filterDb.find(returnedCustomer())
void filterDb.find({ amount: { $gte: 10, $lt: 50 }, placedAt: { $gte: new Date() } })
void filterDb.find({
  status: { $in: ["open", "paid"] },
  $and: [{ customerId: "c1" }, { amount: { $ne: 0 } }],
})
void filterDb.find({ $or: [{ customerId: "c1" }, { status: "paid" }] })
void filterDb.find({
  customerId: { $gt: "c1" },
  placedAt: { $lte: new Date() },
  price: { $gt: Decimal128.fromString("1") },
})
void filterDb.find({ note: null, status: { $ne: "open" } })
void filterDb.find({ customerId: "c1" })
// @ts-expect-error Regular expressions are not scalar filter values.
void filterDb.find({ customerId: { $regex: "c1" } })
// @ts-expect-error A RegExp value is unsupported too.
void filterDb.find({ customerId: /c1/ })
void filterDb.find({ status: { $eq: "paid", $exists: true, $nin: ["open"] } })
const readonlyLogicalFilter = { $and: [{ customerId: "c1" }, { status: "paid" }] } as const
void filterDb.find(readonlyLogicalFilter)
const readonlyNestedLogicalFilter = {
  $and: [{ status: "paid" }, { $or: [{ customerId: "c1" }, { amount: { $gte: 1 } }] }],
} as const
void filterDb.find(readonlyNestedLogicalFilter)
const nestedExtraFilter = () =>
  ({
    $and: [
      { status: "paid" },
      { $or: [{ customerId: "c1" }, { amount: { $gte: 1 }, statuz: true }] },
    ],
  }) as const
// @ts-expect-error A saved nested branch rejects an extra field beside a valid filter.
void filterDb.find(nestedExtraFilter())
void filterDb.find({ note: null, status: "paid" })
void filterDb.find({ enabled: { $exists: true } })
// @ts-expect-error Boolean conditions do not support ordered operators, even beside $exists.
void filterDb.find({ enabled: { $exists: true, $gt: true } })
void filterDb.find({ note: { $eq: null } })
void filterDb.find({ note: { $ne: null } })
const presenceFilterOrders = collection("presence-filter-orders", {
  id: objectId("_id"),
  details: object({ label: string() }),
  tags: array(string()),
})
const presenceFilterDb = mongoshape(nativeDb, { schema: { orders: presenceFilterOrders } }).orders
void presenceFilterDb.find({ details: { $exists: false }, tags: { $exists: true } })
const membershipFilterDefinition = collection("membership-filter-orders", {
  id: objectId("_id"),
  tags: array(oneOf(["sale", "vip"]).nullable())
    .nullable()
    .optional(),
})
const membershipFilterBound = mongoshape(nativeDb, {
  schema: { orders: membershipFilterDefinition },
}).orders
void membershipFilterBound.find({ tags: { $all: ["sale", "vip"], $size: 2 } })
void membershipFilterBound.find({ tags: { $all: ["sale"] as const, $size: 0 } })
void membershipFilterBound.find({ tags: { $size: 2_147_483_647 } })
const dynamicArraySize: number = Math.random() > 0.5 ? 2 : 3
void membershipFilterBound.find({ tags: { $size: dynamicArraySize } })
const allTagsFilter = { tags: { $all: ["sale", "vip"], $size: 2 } } as const
const mutableAllTags: ["sale", "vip"] = ["sale", "vip"]
void membershipFilterBound.find({ tags: { $all: mutableAllTags } })
void membershipFilterBound.findOne(allTagsFilter)
void membershipFilterBound.countDocuments(allTagsFilter)
void membershipFilterBound.distinct("id", allTagsFilter)
void membershipFilterBound.updateOne(allTagsFilter, { $set: { tags: ["sale"] } })
void membershipFilterBound.updateMany(allTagsFilter, { $set: { tags: ["sale"] } })
void membershipFilterBound.deleteOne(allTagsFilter)
void membershipFilterBound.deleteMany(allTagsFilter)
void membershipFilterBound.aggregate().match(allTagsFilter)
const elementFilterDefinition = collection("element-filter-orders", {
  id: objectId("_id"),
  addresses: array(
    object({
      country: oneOf(["GR", "US"]),
      postalCode: string("postal_code").nullable().optional(),
      priority: number(),
    }),
  ),
  shipping: object({ postalCode: string("shipping_postal_code") })
    .nullable()
    .optional(),
})
const elementFilterBound = mongoshape(nativeDb, {
  schema: { orders: elementFilterDefinition },
}).orders
const requestedAddress = { country: "GR", postalCode: { $eq: "10558", $ne: "00000" } } as const
void elementFilterBound.find({ addresses: { $elemMatch: requestedAddress } })
const projectedElementBound = elementFilterBound.aggregate().project({ destinations: "$addresses" })
projectedElementBound.match({ destinations: { $elemMatch: { country: "GR" } } })
const projectedElementUnion =
  Math.random() > 0.5 ? ({ destinations: "$addresses" } as const) : ({ id: 1 } as const)
elementFilterBound
  .aggregate()
  .project(projectedElementUnion)
  .match({
    // @ts-expect-error A projected-row union is rejected if one alternative omits the array.
    destinations: { $elemMatch: { country: "GR" } },
  })
// @ts-expect-error One projected-row alternative does not contain this array.
void elementFilterBound.aggregate().project(projectedElementUnion).unwind("$destinations")
const unchangedElementRows = elementFilterBound.find({
  addresses: { $elemMatch: { country: "GR", postalCode: "10558" } },
})
type ExpectedElementReadRow = {
  id: ObjectId
  addresses: {
    country: "GR" | "US"
    postalCode?: string | null
    priority: number
  }[]
  shipping?: { postalCode: string } | null
}
const unchangedElementRowExact: Equal<
  Awaited<ReturnType<typeof unchangedElementRows.toArray>>[number],
  ExpectedElementReadRow
> = true
const unwoundTags = membershipFilterBound.aggregate().unwind("$tags")
const unwoundTagRowExact: Equal<
  Awaited<ReturnType<typeof unwoundTags.toArray>>[number],
  { id: ObjectId; tags: "sale" | "vip" | null }
> = true
const unwoundTagHelperRowExact: Equal<
  InferQueryRow<typeof unwoundTags>,
  { id: ObjectId; tags: "sale" | "vip" | null }
> = true
const unwoundProjectionAlternatives =
  Math.random() > 0.5 ? ({ id: 1, tags: 1 } as const) : ({ other: "$id", tags: 1 } as const)
const unwoundRowAlternativesResult = membershipFilterBound
  .aggregate()
  .project(unwoundProjectionAlternatives)
  .unwind("$tags")
const unwoundRowAlternativesExact: Equal<
  InferQueryRow<typeof unwoundRowAlternativesResult>,
  | { id: ObjectId; tags: "sale" | "vip" | null }
  | { id: ObjectId; other: ObjectId; tags: "sale" | "vip" | null }
> = true
const unwoundAlternativesExpected: InferQueryRow<typeof unwoundRowAlternativesResult> =
  null as unknown as
    | { id: ObjectId; tags: "sale" | "vip" | null }
    | { id: ObjectId; other: ObjectId; tags: "sale" | "vip" | null }
void unwoundAlternativesExpected
void unwoundRowAlternativesExact
void unwoundTagRowExact
void unwoundTagHelperRowExact
const preservedTags = membershipFilterBound.aggregate().unwind("$tags", {
  preserveNullAndEmptyArrays: true,
})
type ExpectedPreservedTagRow = { id: ObjectId; tags?: "sale" | "vip" | null }
const preservedTagRowExact: Equal<
  InferQueryRow<typeof preservedTags>,
  ExpectedPreservedTagRow
> = true
const defaultTagsWithFalse = membershipFilterBound
  .aggregate()
  .unwind("$tags", { preserveNullAndEmptyArrays: false })
type ExpectedDefaultTagRow = { id: ObjectId; tags: "sale" | "vip" | null }
const defaultTagRowExact: Equal<
  InferQueryRow<typeof defaultTagsWithFalse>,
  ExpectedDefaultTagRow
> = true
declare const preserveAtRuntime: boolean
const maybePreservedTags = membershipFilterBound
  .aggregate()
  .unwind("$tags", { preserveNullAndEmptyArrays: preserveAtRuntime })
const maybePreservedTagRowExact: Equal<
  InferQueryRow<typeof maybePreservedTags>,
  ExpectedPreservedTagRow
> = true
// @ts-expect-error Preservation must be a boolean.
void membershipFilterBound.aggregate().unwind("$tags", { preserveNullAndEmptyArrays: "yes" })
// @ts-expect-error Explicit undefined is not a valid preservation flag.
void membershipFilterBound.aggregate().unwind("$tags", { preserveNullAndEmptyArrays: undefined })
const invalidUnwindOptions = membershipFilterBound
  .aggregate()
  // @ts-expect-error Unwind options reject extra keys.
  .unwind("$tags", { preserveNullAndEmptyArrays: true, extra: true })
declare const invalidUnwindOptionAlternative:
  | { readonly preserveNullAndEmptyArrays: true }
  | { readonly preserveNullAndEmptyArrays: false; readonly extra: true }
// @ts-expect-error Every alternative in a saved options union must be exact.
void membershipFilterBound.aggregate().unwind("$tags", invalidUnwindOptionAlternative)
void preservedTagRowExact
void defaultTagRowExact
void maybePreservedTagRowExact
void invalidUnwindOptions
void preservedTags.match({ tags: null })
void preservedTags.project({ id: 1, tags: 1 })
void preservedTags.group({ _id: "$tags", count: { $count: {} } })
const independentUnwindBound = mongoshape(nativeDb, {
  schema: {
    orders: collection("independent-unwind-orders", {
      id: objectId("_id"),
      required: array(string()),
      nullableContainer: array(string()).nullable(),
      nullableElement: array(string().nullable()),
    }),
  },
}).orders
const independentlyPreserved = independentUnwindBound
  .aggregate()
  .unwind("$required", { preserveNullAndEmptyArrays: true })
type ExpectedRequiredPreservedRow = {
  id: ObjectId
  required?: string
  nullableContainer: string[] | null
  nullableElement: (string | null)[]
}
const requiredPreservedExact: Equal<
  InferQueryRow<typeof independentlyPreserved>,
  ExpectedRequiredPreservedRow
> = true
const independentlyPreservedNullable = independentUnwindBound
  .aggregate()
  .unwind("$nullableContainer", { preserveNullAndEmptyArrays: true })
type ExpectedNullableContainerRow = {
  id: ObjectId
  required: string[]
  nullableContainer?: string | null
  nullableElement: (string | null)[]
}
const nullableContainerPreservedExact: Equal<
  InferQueryRow<typeof independentlyPreservedNullable>,
  ExpectedNullableContainerRow
> = true
const independentlyPreservedElement = independentUnwindBound
  .aggregate()
  .unwind("$nullableElement", { preserveNullAndEmptyArrays: true })
type ExpectedNullableElementRow = {
  id: ObjectId
  required: string[]
  nullableContainer: string[] | null
  nullableElement?: string | null
}
const nullableElementPreservedExact: Equal<
  InferQueryRow<typeof independentlyPreservedElement>,
  ExpectedNullableElementRow
> = true
void requiredPreservedExact
void nullableContainerPreservedExact
void nullableElementPreservedExact
const nestedArrayDefinition = collection("nested-array-orders", {
  id: objectId("_id"),
  groups: array(array(string())),
})
const nestedArrayBound = mongoshape(nativeDb, {
  schema: { orders: nestedArrayDefinition },
}).orders
// @ts-expect-error Unwind does not flatten arrays of arrays.
void nestedArrayBound.aggregate().unwind("$groups")
const unwindChoiceDefinition = collection("unwind-choice-orders", {
  id: objectId("_id"),
  tags: array(string()),
  aliases: array(oneOf(["primary", "secondary"])),
})
const unwindChoiceBound = mongoshape(nativeDb, {
  schema: { orders: unwindChoiceDefinition },
}).orders
declare const chosenArrayPath: "$tags" | "$aliases"
const chosenArrayRows = unwindChoiceBound.aggregate().unwind(chosenArrayPath).toArray()
type ExpectedChosenArrayRow =
  | { id: ObjectId; tags: string; aliases: ("primary" | "secondary")[] }
  | { id: ObjectId; tags: string[]; aliases: "primary" | "secondary" }
const chosenArrayRowExact: Equal<Awaited<typeof chosenArrayRows>[number], ExpectedChosenArrayRow> =
  true
void chosenArrayRowExact
void unwoundTags.group({ _id: "$tags", count: { $count: {} } })
// @ts-expect-error Unwind replaces the array with its element and removes array operators.
void unwoundTags.match({ tags: { $contains: "sale" } })
void membershipFilterBound.aggregate().match({ tags: { $contains: "sale" } })
void elementFilterBound.aggregate().unwind("$addresses").match({ "addresses.postalCode": "10558" })
// @ts-expect-error Dotted operands are not top-level arrays.
void elementFilterBound.aggregate().unwind("$addresses.postalCode")
// @ts-expect-error Unwind accepts a top-level array reference only.
void membershipFilterBound.aggregate().unwind("$tags.0")
// @ts-expect-error Unwind rejects an already scalar field.
void membershipFilterBound.aggregate().unwind("$id")
const broadUnwindReference: string = "$tags"
// @ts-expect-error Broad references cannot prove a legal array field.
void membershipFilterBound.aggregate().unwind(broadUnwindReference)
void unchangedElementRowExact
const alternativeWithoutAddresses =
  Math.random() > 0.5
    ? ({ addresses: { $elemMatch: { country: "GR" } } } as const)
    : ({ shipping: { $exists: true } } as const)
void elementFilterBound.find(alternativeWithoutAddresses)
const mixedNestedElementOperator = {
  addresses: { $elemMatch: { postalCode: { $eq: "10558", $in: ["x"] } } },
} as const
// @ts-expect-error Every nested element operator must be supported.
void elementFilterBound.find(mixedNestedElementOperator)
const invalidNestedElementAlternative =
  Math.random() > 0.5
    ? ({ addresses: { $elemMatch: { country: "GR" } } } as const)
    : ({ addresses: { $elemMatch: { postalCode: { $eq: "10558", $in: ["x"] } } } } as const)
// @ts-expect-error A union with one invalid element condition must be rejected.
void elementFilterBound.find(invalidNestedElementAlternative)
type AddressElementCondition = NonNullable<
  Parameters<typeof elementFilterBound.find>[0]["addresses"]
>["$elemMatch"]
const addressElementConditionProbe: AddressElementCondition = { country: "GR" }
void addressElementConditionProbe
// @ts-expect-error Element condition lookup keeps child keys exact.
const invalidAddressElementConditionProbe: AddressElementCondition = { country: "GR", typo: true }
void invalidAddressElementConditionProbe
void elementFilterBound.find({
  $or: [
    { addresses: { $elemMatch: { country: "GR" } } },
    { addresses: { $elemMatch: { country: "US" } } },
  ],
})
const savedElementAlternative =
  Math.random() > 0.5
    ? ({ $elemMatch: { country: "GR", postalCode: "10558" } } as const)
    : ({ $elemMatch: { country: "US", priority: { $gte: 2 } } } as const)
void elementFilterBound.find({ addresses: savedElementAlternative })
const invalidElementAlternatives =
  Math.random() > 0.5
    ? ({ $elemMatch: { country: "GR", postalCode: { $in: ["10558"] } } } as const)
    : ({ $elemMatch: { country: "US", typo: true } } as const)
// @ts-expect-error Every saved element-condition alternative must be valid.
void elementFilterBound.find({ addresses: invalidElementAlternatives })
void elementFilterBound.updateOne(
  { addresses: { $elemMatch: { country: "GR", postalCode: "10558" } } },
  // @ts-expect-error An element condition does not provide the required shipping parent guard.
  { $set: { "shipping.postalCode": "10558" } },
)
// @ts-expect-error Element conditions must contain at least one field.
void elementFilterBound.find({ addresses: { $elemMatch: {} } })
// @ts-expect-error Element conditions reject unknown siblings.
void elementFilterBound.find({ addresses: { $elemMatch: { country: "GR", typo: true } } })
// @ts-expect-error Element conditions use application names.
void elementFilterBound.find({ addresses: { $elemMatch: { country: "GR", postal_code: "10558" } } })
// @ts-expect-error Element conditions reject nested paths.
void elementFilterBound.find({ addresses: { $elemMatch: { "details.code": "x" } } })
// @ts-expect-error Element conditions reject arrays and nested documents.
void elementFilterBound.find({ addresses: { $elemMatch: { country: ["GR"] } } })
// @ts-expect-error Element conditions reject unsupported operators.
void elementFilterBound.find({ addresses: { $elemMatch: { country: { $in: ["GR"] } } } })
// @ts-expect-error Nullable equality follows the child field nullability.
void elementFilterBound.find({ addresses: { $elemMatch: { country: null } } })
// @ts-expect-error Embedded array elements cannot use scalar membership.
void elementFilterBound.find({ addresses: { $contains: { country: "GR" } } })
// @ts-expect-error $all must have at least one requested value.
void membershipFilterBound.find({ tags: { $all: [] } })
// @ts-expect-error $all excludes null even for nullable array elements.
void membershipFilterBound.find({ tags: { $all: [null] } })
// @ts-expect-error $all values must be declared element choices.
void membershipFilterBound.find({ tags: { $all: ["pending"] } })
const allTagsWithExtraKey = Object.assign(["sale"] as const, { extra: true })
// @ts-expect-error A saved $all tuple rejects visible named extra keys.
void membershipFilterBound.find({ tags: { $all: allTagsWithExtraKey } })
// @ts-expect-error array filter operators reject extra keys.
void membershipFilterBound.find({ tags: { $all: ["sale"], typo: true } })
// @ts-expect-error $size rejects negative literals.
void membershipFilterBound.find({ tags: { $size: -1 } })
// @ts-expect-error $size rejects fractional literals.
void membershipFilterBound.find({ tags: { $size: 1.5 } })
void membershipFilterBound.find({ tags: { $size: 3 } })
void membershipFilterBound.find({ tags: { $size: 999_999_999 } })
// @ts-expect-error $size rejects values over the server integer limit.
void membershipFilterBound.find({ tags: { $size: 2_147_483_648 } })
// @ts-expect-error $size rejects eleven-digit values beyond the server integer limit.
void membershipFilterBound.find({ tags: { $size: 10_000_000_000 } })
// @ts-expect-error $all is only available for arrays.
void membershipFilterBound.find({ id: { $all: ["sale"] } })
// @ts-expect-error Non-scalar fields only support presence checks.
void presenceFilterDb.find({ details: { $eq: { label: "x" } } })
// @ts-expect-error Non-scalar fields require a presence operator.
void presenceFilterDb.find({ tags: {} })
const savedMixedOperators = () => ({ amount: { $gt: 1, $bad: true } })
// @ts-expect-error A mixed condition checks unknown operators even when saved.
void filterDb.find(savedMixedOperators())
const savedCustomerTypo = { customerId: "x", statuz: "paid" }
// @ts-expect-error The saved filter diagnostic points to its extra field.
void filterDb.find(savedCustomerTypo)
// @ts-expect-error A mixed condition is rejected inside a logical branch.
void filterDb.find({ $and: [{ amount: { $gt: 1, $bad: true } }] })
const mixedOperatorUnion = (): { amount: { $gt: number; $bad: true } } | { status: "paid" } =>
  Math.random() > 0.5 ? { amount: { $gt: 1, $bad: true } } : { status: "paid" }
// @ts-expect-error Every alternative in a saved union is checked.
void filterDb.find(mixedOperatorUnion())
const scalarOperatorUnion = (): { amount: number } | { amount: { $gt: number; $bad: true } } =>
  Math.random() > 0.5 ? { amount: 1 } : { amount: { $gt: 1, $bad: true } }
// @ts-expect-error A scalar branch does not hide an invalid operator branch.
void filterDb.find(scalarOperatorUnion())
const nestedOperatorUnion = ():
  | { $and: readonly [{ status: "paid" }] }
  | {
      $or: readonly [{ customerId: string }, { customerId: { $in: string[]; $bad: true } }]
    } =>
  Math.random() > 0.5
    ? { $and: [{ status: "paid" }] }
    : { $or: [{ customerId: "c1" }, { customerId: { $in: ["c2"], $bad: true } }] }
// @ts-expect-error A bad operator in one nested returned alternative remains rejected.
void filterDb.find(nestedOperatorUnion())
// @ts-expect-error Empty scalar condition objects are invalid.
void filterDb.find({ amount: {} })
// @ts-expect-error Direct null equality is only valid for nullable fields.
void filterDb.find({ amount: null })
// @ts-expect-error $eq null is only valid for nullable fields.
void filterDb.find({ amount: { $eq: null } })
// @ts-expect-error $ne null is only valid for nullable fields.
void filterDb.find({ amount: { $ne: null } })
// @ts-expect-error $ne null is invalid for non-nullable oneOf fields too.
void filterDb.find({ status: { $ne: null } })
// @ts-expect-error Null cannot be included in nullable scalar membership.
void filterDb.find({ note: { $nin: [null] } })
// @ts-expect-error Ordering does not accept null on nullable scalars.
void filterDb.find({ note: { $gt: null } })
// @ts-expect-error An invalid extra operator stays rejected beside a valid operator.
void filterDb.find({ amount: { $exists: true, $bad: true } })
type FilterDocument = NonNullable<Awaited<ReturnType<typeof filterDb.findOne>>>
const paidFilterStatusUnion: Equal<FilterDocument["status"], "open" | "paid"> = true
void paidFilterStatusUnion
const paidRows = await filterDb.find(paidFilter()).toArray()
const paidRowsKeepStatusUnion: Equal<(typeof paidRows)[number]["status"], "open" | "paid"> = true
void paidRowsKeepStatusUnion
// @ts-expect-error Unknown sibling must remain rejected beside a valid filter.
void filterDb.find({ customerId: "c1", statuz: "paid" })
// @ts-expect-error Widened oneOf equality is unsafe.
void filterDb.find({ status: "pending" })
const widenedStatus: string = "paid"
// @ts-expect-error A widened status no longer carries the declared literal choice.
void filterDb.find({ status: widenedStatus })
const computedFilterKey: string = "status"
const computedFilter = { [computedFilterKey]: "paid" }
// @ts-expect-error An unnarrowed computed filter key loses the field selection.
void filterDb.find(computedFilter)
const returnedTypo = () => ({ customerId: "c1", statuz: "paid" })
// @ts-expect-error A typo remains rejected when returned from an ordinary function.
void filterDb.find(returnedTypo())
// @ts-expect-error findOne uses the same filter rules as find.
void filterDb.findOne({ status: "paid", statuz: "paid" })
// @ts-expect-error Membership items retain the scalar field type.
void filterDb.find({ amount: { $in: [1, "two"] } })
// @ts-expect-error Membership lists exclude null even when the field is nullable.
void filterDb.find({ note: { $in: ["memo", null] } })
// @ts-expect-error Empty logical tuples are rejected.
void filterDb.find({ $and: [] })
// @ts-expect-error Empty logical tuples are rejected for OR too.
void filterDb.find({ $or: [] })
// @ts-expect-error Invalid field in one OR alternative is rejected.
void filterDb.find({ $or: [{ customerId: "c1" }, { statuz: "paid" }] })
type Selected = InferCollectionSelect<typeof orders>
const selected: Equal<Selected, Expected> = true
void selected
type NewOrder = InferCollectionInput<typeof orders>
const insertInputExact: Equal<NewOrder, { id?: ObjectId; customerId: string; amount: number }> =
  true
void insertInputExact
const withOrdinaryId = collection("x", { id: objectId("_id"), other: objectId() })
type WithOrdinaryId = InferCollectionInput<typeof withOrdinaryId>
// @ts-expect-error Ordinary ObjectId fields are required.
const ordinaryIdIsRequired: WithOrdinaryId = {}
void ordinaryIdIsRequired
const ordinaryIdBound = mongoshape(nativeDb, { schema: { item: withOrdinaryId } }).item
// @ts-expect-error The bound insert also requires an ordinary ObjectId field.
void ordinaryIdBound.insertOne({ id: new ObjectId() })
const underscoredRoot = collection("underscored-root", { _id: objectId(), value: string() })
type UnderscoredRootInput = InferCollectionInput<typeof underscoredRoot>
const underscoredRootExact: Equal<UnderscoredRootInput, { _id?: ObjectId; value: string }> = true
void underscoredRootExact
const scalarOrders = collection("scalar-orders", {
  id: objectId("_id"),
  label: string("label_text"),
  amount: number(),
  enabled: boolean(),
  createdAt: date(),
  status: oneOf("status_text", ["open", "paid"]),
  price: decimal128(),
  payload: binary(),
  token: uuid(),
})
type ScalarInput = InferCollectionInput<typeof scalarOrders>
type ExpectedScalarInput = {
  id?: ObjectId
  label: string
  amount: number
  enabled: boolean
  createdAt: Date
  status: "open" | "paid"
  price: Decimal128
  payload: Binary
  token: UUID
}
const scalarInputExact: Equal<ScalarInput, ExpectedScalarInput> = true
void scalarInputExact
const scalarInput: ScalarInput = {
  label: "a",
  amount: 45,
  enabled: true,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  status: "open",
  price: Decimal128.fromString("1.2"),
  payload: new Binary(),
  token: new UUID(),
}
void scalarInput
// @ts-expect-error The scalar root ID alone may be omitted; other scalar fields stay required.
const incompleteScalarInput: ScalarInput = {
  label: "a",
  amount: 45,
  enabled: true,
  createdAt: new Date(),
  status: "open",
  price: Decimal128.fromString("1.2"),
  payload: new Binary(),
}
void incompleteScalarInput
type ScalarSelect = InferCollectionSelect<typeof scalarOrders>
type ExpectedScalarSelect = {
  id: ObjectId
  label: string
  amount: number
  enabled: boolean
  createdAt: Date
  status: "open" | "paid"
  price: Decimal128
  payload: Binary
  token: UUID
}
const scalarSelectExact: Equal<ScalarSelect, ExpectedScalarSelect> = true
void scalarSelectExact
const scalarDb = mongoshape(nativeDb, { schema: { scalar: scalarOrders } })
void scalarDb.scalar.insertOne({ ...scalarInput, status: "paid" })
// @ts-expect-error Invalid status is rejected beside the valid scalar input shape.
void scalarDb.scalar.insertOne({ ...scalarInput, status: "pending" })
declare const session: ClientSession
const savedScalarOptions = { session }
void scalarDb.scalar.insertOne(scalarInput, savedScalarOptions)
const extraScalarOptions = { session, projection: {} }
// @ts-expect-error Saved insert options reject unsupported keys.
void scalarDb.scalar.insertOne(scalarInput, extraScalarOptions)
// @ts-expect-error An optional root ID still rejects explicit undefined.
void scalarDb.scalar.insertOne({ ...scalarInput, id: undefined })
const savedScalarInput = { ...scalarInput, unexpected: true }
// @ts-expect-error Saved insert inputs reject visible extra keys.
void scalarDb.scalar.insertOne(savedScalarInput)
const scalarInputAlternatives = (choose: boolean) =>
  choose
    ? { ...scalarInput, status: "open" as const }
    : { ...scalarInput, status: "paid" as const, extra: true }
// @ts-expect-error Every branch of a saved input union is checked.
void scalarDb.scalar.insertOne(scalarInputAlternatives(true))
// @ts-expect-error A stored name must be a valid MongoDB field name.
oneOf("bad.name", ["a"])
// @ts-expect-error Insert rejects unknown input until the caller narrows it.
void db.shopOrders.insertOne(unknownBody)
declare const unknownBody: unknown
// @ts-expect-error amount must be a number.
void db.shopOrders.insertOne({ customerId: "c1", amount: "45" })
// @ts-expect-error visible extra keys are rejected.
void db.shopOrders.insertOne({ customerId: "c1", amount: 45, typo: true })
void db.shopOrders.insertOne({ customerId: "c1", amount: 45 })
const insertIdPromise = db.shopOrders.insertOne({ customerId: "c1", amount: 45 })
const insertResultExact: Equal<typeof insertIdPromise, Promise<ObjectId>> = true
void insertResultExact
const insertManyIdPromise = db.shopOrders.insertMany([
  { customerId: "c1", amount: 45 },
  { id: new ObjectId(), customerId: "c2", amount: 30 },
])
const insertManyResultExact: Equal<typeof insertManyIdPromise, Promise<ObjectId[]>> = true
void insertManyResultExact
type InsertedIdElement = Awaited<typeof insertManyIdPromise>[number]
const insertedIdElementExact: Equal<InsertedIdElement, ObjectId> = true
void insertedIdElementExact
const savedBatch: { customerId: string; amount: number }[] = [
  { customerId: "saved-one", amount: 1 },
]
const savedBatchIds = db.shopOrders.insertMany(savedBatch)
const savedBatchResultExact: Equal<typeof savedBatchIds, Promise<ObjectId[]>> = true
void savedBatchResultExact
void db.shopOrders.insertMany([{ customerId: "c1", amount: 45 }], { session: readSession })
// @ts-expect-error insertMany does not expose the driver's ordered option.
void db.shopOrders.insertMany([{ customerId: "c1", amount: 45 }], { ordered: false })
// @ts-expect-error Ordered batches must not be empty.
void db.shopOrders.insertMany([])
// @ts-expect-error Insert batches reject visible extra keys.
void db.shopOrders.insertMany([{ customerId: "c1", amount: 45, typo: true }])
void db.shopOrders.insertMany([
  { customerId: "c1", amount: 45 },
  // @ts-expect-error Every batch item is checked against the insert input.
  { customerId: "c2", amount: "30" },
])
void db.shopOrders.insertMany([
  { customerId: "c1", amount: 45 },
  // @ts-expect-error Explicit undefined is not omission in any batch item.
  { customerId: "c2", amount: 30, id: undefined },
])
const batchAlternatives: (
  | { customerId: string; amount: number }
  | { customerId: string; amount: number; typo: true }
)[] = [
  { customerId: "c1", amount: 45 },
  { customerId: "c2", amount: 30, typo: true },
]
// @ts-expect-error Every alternative in a saved batch expression is checked.
void db.shopOrders.insertMany(batchAlternatives)
const nestedBatchDefinition = collection("nested-batches", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  billing: object("billing_address", { postalCode: string("postal_code") }),
})
const nestedBatchDb = mongoshape(nativeDb, { schema: { batch: nestedBatchDefinition } }).batch
// @ts-expect-error Inline nested inserts reject extra keys.
void nestedBatchDb.insertMany([
  { customerId: "nested-extra", billing: { postalCode: "A2", extra: true } },
])
const nestedBatchAlternatives: (
  | { customerId: string; billing: { postalCode: string } }
  | { customerId: string; billing: { postalCode: string; extra: true } }
)[] = [
  { customerId: "nested-valid", billing: { postalCode: "A1" } },
  { customerId: "nested-extra", billing: { postalCode: "A2", extra: true } },
]
// @ts-expect-error Every saved batch alternative rejects extra nested keys.
void nestedBatchDb.insertMany(nestedBatchAlternatives)
type IsAny<T> = 0 extends 1 & T ? true : false
type RejectAny<T> = IsAny<T> extends true ? never : T
type DeliberatelySubstitutedTotal = { _id: string; total: any }["total"]
// @ts-expect-error Replacing the report total with any must fail this check.
const anyTotalSubstitutionRejected: RejectAny<DeliberatelySubstitutedTotal> = 0
void anyTotalSubstitutionRejected
const idIsNotAny: Equal<IsAny<typeof row.id>, false> = true
const selectedIsNotAny: Equal<IsAny<Selected>, false> = true
const customerIsNotAny: Equal<IsAny<typeof row.customerId>, false> = true
const amountIsNotAny: Equal<IsAny<typeof row.amount>, false> = true
void idIsNotAny
void selectedIsNotAny
void customerIsNotAny

const address = { postalCode: string("postal_code") }
const standardOrders = collection("standard-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]).default("open"),
  shipping: object("shipping_address", address).nullable(),
})
type StandardInput = InferCollectionInput<typeof standardOrders>
const standardInputExact: Equal<
  StandardInput,
  {
    id?: ObjectId
    customerId: string
    amount: number
    status?: "open" | "paid"
    shipping?: { postalCode: string } | null
  }
> = true
void standardInputExact
const standardInput: StandardInput = { customerId: "c1", amount: 45 }
void standardInput
const savedStandardInput = {
  customerId: "c1",
  amount: 45,
  shipping: { postalCode: "x", extra: true },
}
void mongoshape(nativeDb, { schema: { standardOrders } }).standardOrders.insertOne(
  // @ts-expect-error Saved optional nullable embedded inputs reject nested extra keys.
  savedStandardInput,
)
type StandardSelect = InferCollectionSelect<typeof standardOrders>
const postalCodeIsNotAny: Equal<
  IsAny<NonNullable<StandardSelect["shipping"]>["postalCode"]>,
  false
> = true
void postalCodeIsNotAny
const standardSelectExact: Equal<
  StandardSelect,
  {
    id: ObjectId
    customerId: string
    amount: number
    status: "open" | "paid"
    shipping: { postalCode: string } | null
  }
> = true
void standardSelectExact
const changedAmount = collection("changed-amount", { id: objectId("_id"), amount: string() })
type ChangedAmount = InferCollectionInput<typeof changedAmount>
const changedAmountExact: Equal<ChangedAmount, { id?: ObjectId; amount: string }> = true
void changedAmountExact
type ChangedAmountSelect = InferCollectionSelect<typeof changedAmount>
const changedAmountSelectExact: Equal<ChangedAmountSelect, { id: ObjectId; amount: string }> = true
void changedAmountSelectExact
const embeddedId = collection("embedded-id", {
  id: objectId("_id"),
  address: object({ _id: objectId(), postalCode: string() }),
})
type EmbeddedIdInput = InferCollectionInput<typeof embeddedId>
// @ts-expect-error Embedded documents do not receive automatic IDs.
const missingEmbeddedId: EmbeddedIdInput = { address: { postalCode: "x" } }
void missingEmbeddedId
const addressed = collection("addressed", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]).default("open"),
  shipping: object("shipping_address", address).nullable().optional().default(null),
  billing: object(address),
})
type AddressedInput = InferCollectionInput<typeof addressed>
const addressedInput: AddressedInput = {
  customerId: "c1",
  amount: 45,
  billing: { postalCode: "x" },
}
void addressedInput
type AddressedSelect = InferCollectionSelect<typeof addressed>
const addressedSelectExact: Equal<
  AddressedSelect,
  {
    id: ObjectId
    customerId: string
    amount: number
    status: "open" | "paid"
    shipping?: { postalCode: string } | null
    billing: { postalCode: string }
  }
> = true
void addressedSelectExact
const arrayOrders = collection("array-orders", {
  id: objectId("_id"),
  tags: array(string().nullable()).nullable().optional(),
  strictTags: array(string()).nullable(),
  nonNullTags: array(string().nullable()).optional(),
  addresses: array(
    object({ postalCode: string("postal_code"), country: string().default("US") }),
  ).nullable(),
})
const defaultAddressArray = collection("default-address-array", {
  id: objectId("_id"),
  addresses: array(
    "address_list",
    object({
      postalCode: string("postal_code"),
      country: string().default("US"),
    }).nullable(),
  ).default([{ postalCode: "10100" }, null]),
})
type DefaultAddressInput = InferCollectionInput<typeof defaultAddressArray>
type DefaultAddressSelect = InferCollectionSelect<typeof defaultAddressArray>
const defaultAddressInputExact: Equal<
  DefaultAddressInput,
  { id?: ObjectId; addresses?: ({ postalCode: string; country?: string } | null)[] }
> = true
const defaultAddressSelectExact: Equal<
  DefaultAddressSelect,
  { id: ObjectId; addresses: ({ postalCode: string; country: string } | null)[] }
> = true
void defaultAddressInputExact
void defaultAddressSelectExact
type DefaultAddressElementInput = NonNullable<DefaultAddressInput["addresses"]>[number]
type DefaultAddressElementRead = DefaultAddressSelect["addresses"][number]
const inputAddressIsNotAny: Equal<
  IsAny<NonNullable<DefaultAddressElementInput>["postalCode"]>,
  false
> = true
const inputAddressElementIsNotAny: Equal<IsAny<DefaultAddressElementInput>, false> = true
const readAddressIsNotAny: Equal<
  IsAny<NonNullable<DefaultAddressElementRead>["country"]>,
  false
> = true
void inputAddressIsNotAny
void inputAddressElementIsNotAny
void readAddressIsNotAny
const exactAddressElement = { postalCode: "10100", extra: true }
void mongoshape(nativeDb, { schema: { defaultAddressArray } }).defaultAddressArray.insertOne({
  // @ts-expect-error Saved array elements reject nested extra keys.
  addresses: [exactAddressElement],
})
const nullableAddressValues = collection("nullable-address-values", {
  id: objectId("_id"),
  tags: array(string().nullable()),
  addresses: array(object({ postalCode: string() }).nullable()),
  defaultTags: array(string().nullable()).default([null]),
})
const nullableBound = mongoshape(nativeDb, {
  schema: { nullableAddressValues },
}).nullableAddressValues
void nullableBound.insertOne({ tags: [null, "sale"], addresses: [{ postalCode: "x" }, null] })
void nullableBound.insertOne({ tags: [null], addresses: [null] })
void nullableBound.insertOne({ tags: ["sale"], addresses: [{ postalCode: "x" }] })
type NullableArraySelect = InferCollectionSelect<typeof nullableAddressValues>
const directNullElement: NullableArraySelect["tags"] = [null]
const directStringElement: NullableArraySelect["tags"] = ["sale"]
const directEmpty: NullableArraySelect["tags"] = []
void directNullElement
void directStringElement
void directEmpty
// @ts-expect-error Nullable elements do not make the array itself nullable.
const directNullList: NullableArraySelect["tags"] = null
void directNullList
type ArrayInput = InferCollectionInput<typeof arrayOrders>
const arrayInputExact: Equal<
  ArrayInput,
  {
    id?: ObjectId
    tags?: (string | null)[] | null
    strictTags?: string[] | null
    nonNullTags?: (string | null)[]
    addresses?: { postalCode: string; country?: string }[] | null
  }
> = true
void arrayInputExact
const arrayInput: ArrayInput = {
  addresses: [{ postalCode: "10100" }],
  tags: [null],
  strictTags: null,
  nonNullTags: [],
}
void arrayInput
type ArrayInputAddress = NonNullable<ArrayInput["addresses"]>[number]
const inputCountryOptional: Equal<
  {} extends Pick<ArrayInputAddress, "country"> ? true : false,
  true
> = true
void inputCountryOptional
type ArraySelect = InferCollectionSelect<typeof arrayOrders>
type ArrayAddress = NonNullable<ArraySelect["addresses"]>[number]
const countryIsNotAny: Equal<IsAny<ArrayAddress["country"]>, false> = true
void countryIsNotAny
const arraySelectExact: Equal<
  ArraySelect,
  {
    id: ObjectId
    tags?: (string | null)[] | null
    strictTags: string[] | null
    nonNullTags?: (string | null)[]
    addresses: { postalCode: string; country: string }[] | null
  }
> = true
void arraySelectExact
const nullableElement: ArrayInput = { addresses: [], tags: [null, "sale"] }
const nullTags: ArrayInput = { addresses: [], strictTags: null, tags: null }
void nullableElement
void nullTags
void mongoshape(nativeDb, { schema: { arrayOrders } }).arrayOrders.insertOne({
  addresses: [],
  // @ts-expect-error Array string elements reject numbers at bound insertOne.
  tags: [42],
  strictTags: null,
  nonNullTags: [],
})
// @ts-expect-error Elements remain non-nullable when only the array is nullable.
const invalidElement: ArrayInput = { addresses: [], strictTags: [null] }
void invalidElement
// @ts-expect-error The array remains non-nullable when only its elements are nullable.
const invalidArray: ArrayInput = { addresses: [], nonNullTags: null }
void invalidArray
// @ts-expect-error The nested element type is not any.
const badAddress: ArrayInput = { addresses: [{ postalCode: 42 }], tags: [] }
void badAddress
const nestedDefaults = collection("nested-defaults", {
  id: objectId("_id"),
  shipping: object({ postalCode: string("postal_code"), country: string().default("US") }),
})
type NestedInput = InferCollectionInput<typeof nestedDefaults>
const nestedInput: NestedInput = { shipping: { postalCode: "x" } }
void nestedInput
type NestedSelect = InferCollectionSelect<typeof nestedDefaults>
const nestedSelectExact: Equal<
  NestedSelect,
  { id: ObjectId; shipping: { postalCode: string; country: string } }
> = true
void nestedSelectExact
// @ts-expect-error Root ID modifiers are forbidden.
collection("optional-root", { id: objectId("_id").optional(), value: string() })
// @ts-expect-error Root ID nullability is forbidden.
collection("nullable-root", { id: objectId("_id").nullable(), value: string() })
// @ts-expect-error Root ID defaults are forbidden.
collection("default-root", { id: objectId("_id").default(new ObjectId()), value: string() })
void mongoshape(nativeDb, { schema: { addressed } }).addressed.insertOne({
  customerId: "c1",
  amount: 45,
  // @ts-expect-error Extra keys inside a reusable embedded document are rejected.
  billing: { postalCode: "x", extra: true },
})
void mongoshape(nativeDb, { schema: { addressed } }).addressed.findOne({
  // @ts-expect-error Embedded documents are not accepted as whole-object filters.
  billing: { postalCode: "x" },
})
// @ts-expect-error required billing is not made optional by reusing its shape
const missingBilling: AddressedInput = { customerId: "c1", amount: 45 }
void missingBilling
// @ts-expect-error explicit undefined is not omission
const undefinedShipping: AddressedInput = {
  customerId: "c1",
  amount: 45,
  billing: { postalCode: "x" },
  shipping: undefined,
}
void undefinedShipping
// @ts-expect-error default values must belong to the insert type
oneOf(["open", "paid"]).default("pending")
// @ts-expect-error asynchronous factories are unsupported.
string().default(async () => "x")
// @ts-expect-error factories with required arguments are unsupported.
string().default((value: string) => value)
void amountIsNotAny

// @ts-expect-error Unknown application field must be rejected at the key.
void db.shopOrders.findOne({ customer: "c1" })
// @ts-expect-error A mapped ObjectId must not accept a string.
void db.shopOrders.findOne({ id: "507f1f77bcf86cd799439011" })
// @ts-expect-error A string field must not accept a number.
void db.shopOrders.findOne({ customerId: 42 })

// Collection structure diagnostics are asserted at the field or schema entry.
// @ts-expect-error Missing root ID.
collection("missing", { customerId: string() })
// @ts-expect-error Wrong root ID kind.
collection("wrong", { id: string("_id") })
// @ts-expect-error Wrong root ID remains invalid when siblings exist.
collection("wrong-with-sibling", { id: string("_id"), amount: number() })
// @ts-expect-error Duplicate root ID names.
collection("duplicate-id", { id: objectId("_id"), legacyId: objectId("_id") })
// @ts-expect-error Mapped sibling stored-name collision.
collection("mapped-collision", {
  id: objectId("_id"),
  first: string("same"),
  second: number("same"),
})
// @ts-expect-error Unmapped key collides with mapped stored name.
collection("unmapped-collision", { id: objectId("_id"), first: string("second"), second: number() })
collection("nested-unmapped-collision", {
  id: objectId("_id"),
  // @ts-expect-error An unmapped nested key collides with a mapped stored name.
  address: object({ postalCode: string("postal_code"), postal_code: string() }),
})
// @ts-expect-error Empty application field name.
collection("empty-field", { id: objectId("_id"), "": string() })
// @ts-expect-error Dotted application field name.
collection("dotted-field", { id: objectId("_id"), "a.b": string() })
// @ts-expect-error Leading dollar application field name.
collection("dollar-field", { id: objectId("_id"), $bad: string() })
// @ts-expect-error NUL application field name.
collection("nul-field", { id: objectId("_id"), ["bad\0name"]: string() })
// @ts-expect-error Empty stored field name.
collection("empty-stored", { id: objectId("_id"), bad: string("") })
// @ts-expect-error Dotted stored field name.
collection("dotted-stored", { id: objectId("_id"), bad: string("a.b") })
// @ts-expect-error Leading dollar stored field name.
collection("dollar-stored", { id: objectId("_id"), bad: string("$bad") })
// @ts-expect-error NUL stored field name.
collection("nul-stored", { id: objectId("_id"), bad: string("bad\0name") })
// @ts-expect-error Invalid stored names are rejected at the constructor.
string("bad.name")
mongoshape(nativeDb, {
  // @ts-expect-error Duplicate stored collection names.
  schema: { first: orders, second: collection("orders", { id: objectId("_id") }) },
})
// @ts-expect-error Non-definition schema value.
mongoshape(nativeDb, { schema: { bad: { name: "orders" } } })

const lazyFind = db.shopOrders.find()
const lazyFindRows = lazyFind.toArray()
const lazyFindElement: Equal<Awaited<typeof lazyFindRows>[number], Expected> = true
void lazyFindElement
const firstLazyRow = (await lazyFindRows)[0]
if (firstLazyRow) void firstLazyRow.amount
for await (const lazyFindRow of lazyFind) {
  const lazyFindIterationType: Equal<typeof lazyFindRow, Expected> = true
  void lazyFindIterationType
  void lazyFindRow.amount
}

const rankedPaidOrders = qualifyingPaidTotals.project({ _id: 0, customerId: "$_id", total: 1 })
const renamedPaidRows = rankedPaidOrders.toArray()
const renamedPaidRowsExact: Equal<
  Awaited<typeof renamedPaidRows>,
  { customerId: string; total: number }[]
> = true
void renamedPaidRowsExact
async function assertRankedIterationType() {
  for await (const row of rankedPaidTotals) {
    const rowExact: Equal<typeof row, { customerId: string; total: number }> = true
    void rowExact
  }
}
void assertRankedIterationType
const idOnlyAggregateRows = qualifyingPaidTotals.project({ _id: 1 }).toArray()
const idOnlyAggregateRowsExact: Equal<Awaited<typeof idOnlyAggregateRows>, { _id: string }[]> = true
void idOnlyAggregateRowsExact
const idOnlyApplicationRows = projectionDb.aggregate().project({ id: 1 }).toArray()
const idOnlyApplicationRowsExact: Equal<
  Awaited<typeof idOnlyApplicationRows>,
  { id: ObjectId }[]
> = true
void idOnlyApplicationRowsExact
const idAndExcludedAmountRows = projectionDb.aggregate().project({ id: 1, amount: 0 }).toArray()
const idAndExcludedAmountExact: Equal<
  Awaited<typeof idAndExcludedAmountRows>,
  { id: ObjectId; customerId: string; shipping?: { postalCode: string } | null; tags: string[] }[]
> = true
void idAndExcludedAmountExact
// @ts-expect-error A mapped root ID must use its declared application name.
projectionDb.aggregate().project({ _id: 1 })
const underscoreIdOrders = collection("pipeline-underscore-id", {
  _id: objectId(),
  label: string(),
  amount: number(),
})
const underscoreIdOnly = mongoshape(nativeDb, { schema: { underscoreIdOrders } })
  .underscoreIdOrders.aggregate()
  .project({ _id: 1 })
  .toArray()
const underscoreIdOnlyExact: Equal<Awaited<typeof underscoreIdOnly>, { _id: ObjectId }[]> = true
void underscoreIdOnlyExact
const legacyIdOrders = collection("pipeline-legacy-id", {
  id: objectId("_id"),
  _id: string("legacy"),
  amount: number(),
})
const legacyIdPipeline = mongoshape(nativeDb, {
  schema: { legacyIdOrders },
}).legacyIdOrders.aggregate()
const legacyIdOnlyRows = legacyIdPipeline.project({ id: 0, _id: 1 }).toArray()
const legacyIdOnlyRowsExact: Equal<Awaited<typeof legacyIdOnlyRows>, { _id: string }[]> = true
void legacyIdOnlyRowsExact
const legacyIdWithRootRows = legacyIdPipeline.project({ _id: 1 }).toArray()
const legacyIdWithRootRowsExact: Equal<
  Awaited<typeof legacyIdWithRootRows>,
  { id: ObjectId; _id: string }[]
> = true
void legacyIdWithRootRowsExact
const excludedLegacyIdRows = legacyIdPipeline.project({ _id: 0 }).toArray()
const excludedLegacyIdRowsExact: Equal<
  Awaited<typeof excludedLegacyIdRows>,
  { id: ObjectId; amount: number }[]
> = true
void excludedLegacyIdRowsExact
// @ts-expect-error Excluding the legacy field cannot be combined with including amount.
legacyIdPipeline.project({ _id: 0, amount: 1 })
// @ts-expect-error Including the legacy field cannot be combined with excluding amount.
legacyIdPipeline.project({ _id: 1, amount: 0 })
// @ts-expect-error The legacy field still participates in mixed mode checks after dropping id.
legacyIdPipeline.project({ id: 0 }).project({ _id: 0, amount: 1 })
// @ts-expect-error A copy alias cannot be named _id.
legacyIdPipeline.project({ _id: "$amount" })
// @ts-expect-error The legacy field selection must be a single flag.
legacyIdPipeline.project({ _id: zeroOrOne })
const savedRename = { _id: 0, customerId: "$_id", total: 1 } as const
const savedRenameRows = qualifyingPaidTotals.project(savedRename).toArray()
const savedRenameRowsExpected: { customerId: string; total: number }[] = await savedRenameRows
void savedRenameRowsExpected
const chooseGroupedColumns = (includeTotal: boolean) =>
  includeTotal ? ({ _id: 0, total: 1 } as const) : ({ _id: 0, customerId: "$_id" } as const)
const selectedGroupedRows = qualifyingPaidTotals.project(chooseGroupedColumns(true)).toArray()
type SelectedGroupedRow = Awaited<typeof selectedGroupedRows>[number]
const selectedGroupedUnionExact: Equal<
  SelectedGroupedRow,
  { total: number } | { customerId: string }
> = true
const selectedGroupedRowExpected: { total: number } | { customerId: string } = (
  await selectedGroupedRows
)[0]!
void [selectedGroupedUnionExact, selectedGroupedRowExpected]
const renamedKeyByBranch = (useCustomerId: boolean) =>
  useCustomerId ? ({ _id: 0, label: "$_id" } as const) : ({ _id: 0, label: "$total" } as const)
const mixedAliasRows = qualifyingPaidTotals.project(renamedKeyByBranch(true)).toArray()
const mixedAliasExpected: ({ label: string } | { label: number })[] = await mixedAliasRows
void mixedAliasExpected
// @ts-expect-error A later filter must be valid for every projected branch sharing an alias.
qualifyingPaidTotals.project(renamedKeyByBranch(true)).match({ label: "customer" })
const totalSelectionByBranch = (includeTotal: boolean) =>
  includeTotal
    ? ({ _id: 0, customerId: "$_id", total: 1 } as const)
    : ({ _id: 0, customerId: "$_id" } as const)
void qualifyingPaidTotals.project(totalSelectionByBranch(true)).sort({ customerId: 1 })
// @ts-expect-error Sort must be valid in every visible projection alternative.
void qualifyingPaidTotals.project(totalSelectionByBranch(true)).sort({ total: 1 })
const firstCustomerProjection = qualifyingPaidTotals.project(totalSelectionByBranch(true))
const secondCustomerProjection = firstCustomerProjection.project({ customerId: 1 })
const secondCustomerRows = secondCustomerProjection.toArray()
const secondCustomerRowsAsExpected: { customerId: string }[] = await secondCustomerRows
const secondCustomerRow = secondCustomerRowsAsExpected[0]!
const secondCustomerName: string = secondCustomerRow.customerId
// @ts-expect-error The repeated projection removes the group total.
void secondCustomerRow.total
void secondCustomerName
const totalOrKey = (numeric: boolean) =>
  numeric ? ({ _id: 0, result: "$total" } as const) : ({ _id: 0, result: "$_id" } as const)
const heterogeneousTotals = qualifyingPaidTotals.project(totalOrKey(true))
const heterogeneousRepeated = heterogeneousTotals.project({ again: "$result" }).toArray()
const heterogeneousRepeatedExact: Equal<
  Awaited<typeof heterogeneousRepeated>,
  ({ again: number } | { again: string })[]
> = true
void heterogeneousRepeatedExact
// @ts-expect-error A shared numeric/string alias is not safe for a numeric filter.
heterogeneousTotals.match({ result: { $gte: 1 } })
// @ts-expect-error A shared numeric/string alias is not safe as a sum source.
heterogeneousTotals.group({ _id: null, sum: { $sum: "$result" } })
const nestedAlternatives = (useShipping: boolean) =>
  useShipping ? ({ id: 0, output: "$shipping" } as const) : ({ id: 0, output: "$billing" } as const)
const nestedProjectionOrders = collection("pipeline-nested-branches", {
  id: objectId("_id"),
  shipping: object("shipping_address", { postalCode: string("postal_code"), city: string() })
    .nullable()
    .optional(),
  billing: object("billing_address", { zip: number("zip_code") })
    .nullable()
    .optional(),
})
const nestedPipeline = mongoshape(nativeDb, { schema: { nestedProjectionOrders } })
  .nestedProjectionOrders.aggregate()
  .project(nestedAlternatives(true))
const nestedPipelineRows = nestedPipeline.toArray()
const nestedPipelineRowsExact: Equal<
  Awaited<typeof nestedPipelineRows>,
  ({ output?: { postalCode: string; city: string } | null } | { output?: { zip: number } | null })[]
> = true
void nestedPipelineRowsExact
// @ts-expect-error Nested output leaves are available only in the shipping alternative.
nestedPipeline.match({ "output.postalCode": "x" })
// @ts-expect-error Group references must exist in every nested alternative.
nestedPipeline.group({ _id: "$output.postalCode" })
// @ts-expect-error Copy references must exist in every nested alternative.
nestedPipeline.project({ postal: "$output.postalCode" })
const repeatedNestedPipeline = nestedPipeline.project({ output: 1 }).toArray()
const repeatedNestedExact: Equal<
  Awaited<typeof repeatedNestedPipeline>,
  Awaited<typeof nestedPipelineRows>
> = true
void repeatedNestedExact
// @ts-expect-error Logical filters cannot reference a leaf absent from one alternative.
nestedPipeline.match({ $or: [{ "output.postalCode": "x" }] })
// @ts-expect-error Logical filters cannot reference a leaf absent from one alternative.
nestedPipeline.match({ $and: [{ "output.postalCode": "x" }] })
const embeddedIdProjectionOrders = collection("pipeline-embedded-id", {
  id: objectId("_id"),
  embedded: object("embedded_doc", { _id: string(), label: string() }),
})
const embeddedIdProjectionRows = await mongoshape(nativeDb, {
  schema: { embeddedIdProjectionOrders },
})
  .embeddedIdProjectionOrders.aggregate()
  .project({ id: 0, "embedded.label": 1 })
  .toArray()
const embeddedIdProjectionExact: Equal<
  typeof embeddedIdProjectionRows,
  { embedded?: { label: string } }[]
> = true
// @ts-expect-error An embedded stored _id is not selected by default.
void embeddedIdProjectionRows[0]!.embedded._id
void embeddedIdProjectionExact
const optionalPipelineSelection: { total?: 1 } = {}
// @ts-expect-error Optional erased selections do not identify a complete projection branch.
qualifyingPaidTotals.project(optionalPipelineSelection)
const widenedPipelineFlag: { total: number } = { total: 1 }
// @ts-expect-error Nonliteral projection flags lose the selected row shape.
qualifyingPaidTotals.project(widenedPipelineFlag)
// @ts-expect-error The ID selection must be a single flag.
projectionDb.aggregate().project({ id: zeroOrOne })
const ambiguousIdProjection = { id: zeroOrOne, amount: 1 } as const
// @ts-expect-error A saved projection cannot include or exclude the ID with the same flag.
projectionDb.aggregate().project(ambiguousIdProjection)
void projectionDb.aggregate().project({ id: 0, amount: 1 })
void projectionDb.aggregate().project({ id: 1, amount: 1 })
const ambiguousGroupedIdProjection = () => ({ _id: zeroOrOne, total: 1 }) as const
// @ts-expect-error The grouped ID selection must be a single flag.
qualifyingPaidTotals.project(ambiguousGroupedIdProjection())
void qualifyingPaidTotals.project({ _id: 0, total: 1 })
const selectIdProjection = (includeId: boolean) =>
  includeId ? ({ id: 1, amount: 1 } as const) : ({ id: 0, amount: 1 } as const)
const selectIdQuery = projectionDb.aggregate().project(selectIdProjection(true))
const selectIdRows = await selectIdQuery.toArray()
const selectIdRowsExact: Equal<
  typeof selectIdRows,
  ({ amount: number } | { id: ObjectId; amount: number })[]
> = true
void selectIdRowsExact
for (const row of selectIdRows) {
  const amount: number = row.amount
  void amount
  // @ts-expect-error The ID only exists in one projection alternative.
  void row.id
  if ("id" in row) void row.id.toHexString()
}
for await (const row of selectIdQuery) {
  const amount: number = row.amount
  void amount
  // @ts-expect-error The ID only exists in one projection alternative.
  void row.id
  if ("id" in row) void row.id.toHexString()
}
// @ts-expect-error Sort must be valid in both ID projection alternatives.
void selectIdQuery.sort({ id: 1 })
void selectIdQuery.sort({ amount: 1 })
declare const amountFlagOrReference: 1 | "$customerId"
// @ts-expect-error A projected field cannot alternate between a flag and a copy reference.
projectionDb.aggregate().project({ amount: amountFlagOrReference })
void projectionDb.aggregate().project({ amount: "$customerId" })
// @ts-expect-error Later stages must work for every projection alternative.
qualifyingPaidTotals.project(chooseGroupedColumns(true)).match({ total: { $gte: 0 } })
const invalidProjectionAlternative = (includeAmount: boolean) =>
  includeAmount ? ({ _id: 0, total: 1 } as const) : ({ _id: 0, typo: 1 } as const)
// @ts-expect-error Every projection alternative is checked for undeclared fields.
qualifyingPaidTotals.project(invalidProjectionAlternative(true))
const overlappingProjectionAlternative = (overlap: boolean) =>
  overlap
    ? ({ id: 0, shipping: 1, "shipping.postalCode": 1 } as const)
    : ({ id: 0, shipping: 1 } as const)
// @ts-expect-error Every returned projection alternative is checked for overlapping paths.
projectionDb.aggregate().project(overlappingProjectionAlternative(true))
// @ts-expect-error Pipeline projections must be nonempty.
qualifyingPaidTotals.project({})
// @ts-expect-error Inclusion flags on undeclared output names are not field copies.
qualifyingPaidTotals.project({ typo: 1 })
// @ts-expect-error Unknown aliases cannot collide with the reserved group key.
qualifyingPaidTotals.project({ _id: "$_id" })
// @ts-expect-error Inclusion and exclusion modes cannot be mixed.
projectionDb.aggregate().project({ amount: 1, customerId: 0 })
const renamedFirst = (await renamedPaidRows)[0]!
// @ts-expect-error The order ID is dropped by the projection.
void renamedFirst.id
// @ts-expect-error The grouped key is renamed by the projection.
void renamedFirst._id
// @ts-expect-error The source ID was removed, so the stored-name spelling is unavailable.
qualifyingPaidTotals.project({ _id: 0 }).project({ _id: 1 })

const addressPipeline = projectionDb
  .aggregate()
  .project({ id: 0, destination: "$shipping", tags: 1 })
const copiedAddressRows = addressPipeline.toArray()
type CopiedAddressRow = Awaited<typeof copiedAddressRows>[number]
const copiedAddressKeys: Equal<keyof CopiedAddressRow, "destination" | "tags"> = true
const copiedAddressRowsExact: Equal<
  Awaited<typeof copiedAddressRows>,
  { destination?: { postalCode: string } | null; tags: string[] }[]
> = true
const copiedAddressRowsExpected: { destination?: { postalCode: string } | null; tags: string[] }[] =
  await copiedAddressRows
const copiedAddressValue: { postalCode: string } | null | undefined =
  copiedAddressRowsExpected[0]!.destination
for await (const copiedAddressRow of addressPipeline) {
  const copiedAddressIterationExact: Equal<
    typeof copiedAddressRow,
    { destination?: { postalCode: string } | null; tags: string[] }
  > = true
  void copiedAddressIterationExact
}
// @ts-expect-error The order ID is not in the projected pipeline row.
void copiedAddressRowsExpected[0]!.id
void [copiedAddressKeys, copiedAddressValue, copiedAddressRowsExact]
const copiedAddressPipeline = addressPipeline
  .project({ destination: 1 })
  .match({ "destination.postalCode": "10558" })
void copiedAddressPipeline
const dottedPipelineProjection = projectionDb.aggregate().project({ "shipping.postalCode": 1 })
const dottedPipelineRows = dottedPipelineProjection.toArray()
const dottedPipelineExpected: { id: ObjectId; shipping?: { postalCode: string } }[] =
  await dottedPipelineRows
void dottedPipelineExpected
const excludedNestedThenCopied = projectionDb
  .aggregate()
  .project({ "shipping.postalCode": 0 })
  .project({ id: 0, destination: "$shipping" })
const excludedNestedRows = excludedNestedThenCopied.toArray()
const excludedNestedExpected: { destination?: Record<string, never> | null }[] =
  await excludedNestedRows
void excludedNestedExpected
const copiedTagsRows = projectionDb.aggregate().project({ id: 0, selectedTags: "$tags" }).toArray()
const copiedTagsExpected: { selectedTags: string[] }[] = await copiedTagsRows
void copiedTagsExpected
// @ts-expect-error An inclusion copy drops unselected source fields.
projectionDb.aggregate().project({ id: 0, destination: "$shipping" }).match({ amount: 1 })
const copiedLeafRows = projectionDb
  .aggregate()
  .project({ id: 0, postal: "$shipping.postalCode" })
  .toArray()
type CopiedLeafRow = Awaited<typeof copiedLeafRows>[number]
const copiedLeafKeys: Equal<keyof CopiedLeafRow, "postal"> = true
const copiedLeafExact: Equal<CopiedLeafRow["postal"], string | undefined> = true
void [copiedLeafKeys, copiedLeafExact]

const conditionalAliasOrders = collection("pipeline-conditional-aliases", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  nickname: string().optional(),
  note: string().nullable(),
  amount: number(),
  shipping: object({ city: string() }).nullable().optional(),
})
const conditionalAliases = mongoshape(nativeDb, {
  schema: { conditionalAliasOrders },
}).conditionalAliasOrders
declare const chooseAlias: boolean
const optionalAlias = conditionalAliases
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$nickname" })
for (const row of await optionalAlias.toArray()) {
  const exact: Equal<typeof row.label, string | undefined> = true
  // @ts-expect-error The selected nickname can be absent.
  row.label.toUpperCase()
  // @ts-expect-error A possibly absent alias cannot be assigned to a string.
  const label: string = row.label
  if ("label" in row) row.label.toUpperCase()
  void [exact, label]
}
const repeatedAlias = optionalAlias.project({ renamed: "$label" })
for (const row of await repeatedAlias.toArray()) {
  const exact: Equal<typeof row.renamed, string | undefined> = true
  // @ts-expect-error Copying the alias again preserves its optionality.
  row.renamed.toUpperCase()
  if ("renamed" in row) row.renamed.toUpperCase()
  void exact
}
const nullableAlias = conditionalAliases
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$note" })
for (const row of await nullableAlias.toArray()) {
  const exact: Equal<typeof row.label, string | null> = true
  // @ts-expect-error The selected note can be null.
  row.label.toUpperCase()
  if (row.label !== null) row.label.toUpperCase()
  void exact
}
const optionalLeafAlias = conditionalAliases
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$shipping.city" })
for (const row of await optionalLeafAlias.toArray()) {
  const exact: Equal<typeof row.label, string | undefined> = true
  // @ts-expect-error The alias is absent when the selected city's parent is missing or null.
  row.label.toUpperCase()
  if ("label" in row) row.label.toUpperCase()
  void exact
}
const heterogeneousAlias = conditionalAliases
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$amount" })
// @ts-expect-error A numeric filter is invalid when the selected alias is a string.
heterogeneousAlias.match({ label: 5 })
void heterogeneousAlias.sort({ label: 1 })

declare const chooseOtherAlias: boolean
const independentAliases = conditionalAliases.aggregate().project({
  id: 0,
  label: chooseAlias ? "$customerId" : "$nickname",
  comment: chooseOtherAlias ? "$customerId" : "$note",
  amount: 1,
})
for await (const row of independentAliases) {
  const labelExact: Equal<typeof row.label, string | undefined> = true
  const commentExact: Equal<typeof row.comment, string | null> = true
  const amountExact: Equal<typeof row.amount, number> = true
  void [labelExact, commentExact, amountExact]
}
const requiredAlias = paymentOrdersBound
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$status" })
for (const row of await requiredAlias.toArray()) {
  const exact: Equal<typeof row.label, string> = true
  row.label.toUpperCase()
  void exact
}
const correlatedAliasRows = conditionalAliases
  .aggregate()
  .project(
    chooseAlias
      ? { id: 0, marker: "$amount", label: "$nickname" }
      : { id: 0, marker: "$customerId", label: "$note" },
  )
  .toArray()
const correlatedAliasExact: Equal<
  Awaited<typeof correlatedAliasRows>[number],
  { marker: number; label?: string } | { marker: string; label: string | null }
> = true
void correlatedAliasExact

// @ts-expect-error A copied alias cannot reuse a stored name from a retained field.
projectionDb.aggregate().project({ shipping: 1, shipping_address: "$shipping" })
// @ts-expect-error A parent and its child cannot both be selected.
projectionDb.aggregate().project({ shipping: 1, "shipping.postalCode": 1 })
const emptyLazyFind = db.shopOrders.find({}, { session })
const emptyLazyFindRows = emptyLazyFind.toArray()
const emptyLazyFindElement: Equal<Awaited<typeof emptyLazyFindRows>[number], Expected> = true
void emptyLazyFindElement
// @ts-expect-error An explicit undefined filter is invalid; omit the argument for an unfiltered query.
void db.shopOrders.find(undefined)
// @ts-expect-error An explicit undefined filter remains invalid when options are supplied.
void db.shopOrders.find(undefined, { session })
// @ts-expect-error Find rejects unknown sort paths.
void db.shopOrders.find({}, { sort: { amount: -1, unknown: 1 } })
// @ts-expect-error FindOne does not accept page options.
void db.shopOrders.findOne({}, { skip: 1 })
// @ts-expect-error Lazy result indexing remains unchecked.
void (await lazyFindRows)[0].amount

const conditionalSumDefinition = collection("conditional-sums", {
  id: objectId("_id"),
  amount: number(),
  fee: number().optional(),
  price: decimal128("unit_price"),
  maybePrice: decimal128().nullable(),
})
const conditionalSums = mongoshape(nativeDb, {
  schema: { conditionalSums: conditionalSumDefinition },
}).conditionalSums
declare const choosePrice: boolean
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
