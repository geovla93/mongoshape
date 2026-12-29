import { paidTotals } from "./aggregation.types.js"
import { facetJoinBound, type Equal, nativeDb, reportOrdersBound } from "./fixtures.types.js"
import { InferQueryRow } from "mongoshape"
import { ObjectId } from "mongodb"
import { collection, mongoshape, string, uuid } from "mongoshape"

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
const uuidJoinLocals = collection("uuid-join-locals", {
  id: uuid("_id"),
  foreignId: uuid("foreign_id"),
})
const uuidJoinForeign = collection("uuid-join-foreign", {
  id: string("_id"),
  foreignId: uuid("foreign_id"),
})
const stringJoinForeign = collection("string-join-foreign", {
  id: string("_id"),
  foreignId: string("foreign_id"),
})
const uuidJoinDb = mongoshape(nativeDb, {
  schema: { uuidJoinLocals, uuidJoinForeign, stringJoinForeign },
})
void uuidJoinDb.uuidJoinLocals.aggregate().lookup({
  from: "uuidJoinForeign",
  localField: "foreignId",
  foreignField: "foreignId",
  as: "matches",
})
// @ts-expect-error UUID fields cannot join to a string field.
void uuidJoinDb.uuidJoinLocals.aggregate().lookup({
  from: "stringJoinForeign",
  localField: "foreignId",
  foreignField: "foreignId",
  as: "matches",
})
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
