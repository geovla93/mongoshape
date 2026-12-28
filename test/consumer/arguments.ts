import { MongoClient, ObjectId } from "mongodb"
import {
  array,
  collection,
  date,
  decimal128,
  mongoshape,
  object,
  objectId,
  string,
  number,
  oneOf,
} from "mongoshape"
import type { InferCollectionSelect, InferQueryRow } from "mongoshape"

const client = new MongoClient("mongodb://127.0.0.1:27017")
const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
})
const bound = mongoshape(client.db(), { schema: { orders } }).orders
const id = new ObjectId()
void bound.deleteOne({ customerId: "c1" }, { session: client.startSession() })
void bound.deleteMany({}, { session: client.startSession() })
// @ts-expect-error deleteOne must not accept a visibly empty filter.
void bound.deleteOne({})
// @ts-expect-error deleteOne requires a filter argument.
void bound.deleteOne()
// @ts-expect-error deleteMany requires a filter argument.
void bound.deleteMany()
// @ts-expect-error deleteOne rejects unsupported options.
void bound.deleteOne({ customerId: "c1" }, { limit: 1 })
// @ts-expect-error deleteMany rejects unsupported options.
void bound.deleteMany({}, { limit: 1 })
// @ts-expect-error Delete filters reject hidden invalid keys.
void bound.deleteOne({ id, typo: true })
// @ts-expect-error Delete filters reject hidden invalid keys.
void bound.deleteMany({ id, typo: true })
const invalidSavedDeleteFilter = { customerId: "c1", typo: true }
// @ts-expect-error Saved delete filters reject hidden invalid keys.
void bound.deleteOne(invalidSavedDeleteFilter)
// @ts-expect-error Saved delete filters reject hidden invalid keys.
void bound.deleteMany(invalidSavedDeleteFilter)
const lookupCustomers = collection("customers", {
  id: objectId("_id"),
  code: string("customer_code"),
  managerId: objectId("manager_id"),
  displayName: string("display_name"),
  optionalDetails: object({ code: string() }).optional(),
})
const topLevelOnly = collection("top_level_only", {
  id: objectId("_id"),
  details: object({ code: string() }),
})
const lookupBound = mongoshape(client.db(), {
  schema: { shopOrders: orders, shopCustomers: lookupCustomers, topLevelOnly },
})
const customerJoin = lookupBound.shopOrders.aggregate().lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "matches",
})
const reshapedJoin = lookupBound.shopOrders
  .aggregate()
  .project({ lookupKey: "$customerId" })
  .lookup({
    from: "shopCustomers",
    localField: "lookupKey",
    foreignField: "code",
    as: "matches",
  })
type ReshapedJoinRow = InferQueryRow<typeof reshapedJoin>
const reshapedCustomerKey: string = null as unknown as ReshapedJoinRow["lookupKey"]
void reshapedCustomerKey
const projectedBuyerJoin = lookupBound.shopOrders
  .aggregate()
  .project({ buyer: "$customerId", amount: 1 })
  .lookup({
    from: "shopCustomers",
    localField: "buyer",
    foreignField: "code",
    as: "matches",
  })
type ProjectedBuyerJoinRow = InferQueryRow<typeof projectedBuyerJoin>
type ExpectedProjectedBuyerJoin = { id: ObjectId; buyer: string; amount: number } & {
  matches: InferCollectionSelect<typeof lookupCustomers>[]
}
const expectedProjectedBuyerJoin: ExpectedProjectedBuyerJoin =
  null as unknown as ProjectedBuyerJoinRow
const actualProjectedBuyerJoin: ProjectedBuyerJoinRow =
  null as unknown as ExpectedProjectedBuyerJoin
void expectedProjectedBuyerJoin
void actualProjectedBuyerJoin
// @ts-expect-error The source key is no longer present after projection.
projectedBuyerJoin.match({ customerId: "c1" })
// @ts-expect-error Dotted paths cannot be used to traverse the joined array.
projectedBuyerJoin.match({ "matches.displayName": "Ada" })
const groupedBuyerJoin = lookupBound.shopOrders
  .aggregate()
  .group({ _id: "$customerId", amount: { $sum: "$amount" } })
  .lookup({
    from: "shopCustomers",
    localField: "_id",
    foreignField: "code",
    as: "matches",
  })
type GroupedBuyerJoinRow = InferQueryRow<typeof groupedBuyerJoin>
type ExpectedGroupedBuyerJoin = { _id: string; amount: number } & {
  matches: InferCollectionSelect<typeof lookupCustomers>[]
}
const expectedGroupedBuyerJoin: ExpectedGroupedBuyerJoin = null as unknown as GroupedBuyerJoinRow
const actualGroupedBuyerJoin: GroupedBuyerJoinRow = null as unknown as ExpectedGroupedBuyerJoin
void expectedGroupedBuyerJoin
void actualGroupedBuyerJoin
const branchWithDiscardedBuyer =
  Math.random() > 0.5
    ? lookupBound.shopOrders.aggregate().project({ buyer: "$customerId" })
    : lookupBound.shopOrders.aggregate().project({ amount: 1 })
// @ts-expect-error The current join key must exist on every possible row alternative.
branchWithDiscardedBuyer.lookup({
  from: "shopCustomers",
  localField: "buyer",
  foreignField: "code",
  as: "matches",
})
// @ts-expect-error A foreign field is resolved only against its selected collection definition.
projectedBuyerJoin.lookup({
  from: "shopCustomers",
  localField: "buyer",
  foreignField: "matches.displayName",
  as: "otherMatches",
})
type ExpectedCustomerJoin = InferCollectionSelect<typeof orders> & {
  matches: InferCollectionSelect<typeof lookupCustomers>[]
}
const expectedCustomerJoin: ExpectedCustomerJoin = null as unknown as InferQueryRow<
  typeof customerJoin
>
const actualCustomerJoin: InferQueryRow<typeof customerJoin> =
  null as unknown as ExpectedCustomerJoin
void expectedCustomerJoin
void actualCustomerJoin
const savedJoinAlternatives =
  Math.random() > 0.5
    ? ({
        from: "shopCustomers",
        localField: "customerId",
        foreignField: "code",
        as: "matches",
      } as const)
    : ({
        from: "shopCustomers",
        localField: "id",
        foreignField: "id",
        as: "byId",
      } as const)
const correlatedJoin = lookupBound.shopOrders.aggregate().lookup(savedJoinAlternatives)
type CorrelatedJoinExpected =
  | (InferCollectionSelect<typeof orders> & {
      matches: InferCollectionSelect<typeof lookupCustomers>[]
    })
  | (InferCollectionSelect<typeof orders> & {
      byId: InferCollectionSelect<typeof lookupCustomers>[]
    })
const correlatedJoinExpected: CorrelatedJoinExpected = null as unknown as InferQueryRow<
  typeof correlatedJoin
>
const correlatedJoinActual: InferQueryRow<typeof correlatedJoin> =
  null as unknown as CorrelatedJoinExpected
void correlatedJoinExpected
void correlatedJoinActual
lookupBound.shopCustomers.aggregate().lookup({
  from: "shopCustomers",
  localField: "managerId",
  foreignField: "id",
  as: "reports",
})
const schemaKeyQuery = lookupBound.shopOrders.aggregate()
// @ts-expect-error Joins accept schema keys from the originating binding.
schemaKeyQuery.lookup({
  from: "customers",
  localField: "customerId",
  foreignField: "code",
  as: "matches",
})
const storedNameQuery = lookupBound.shopOrders.aggregate()
// @ts-expect-error Stored-only names are not application field names.
storedNameQuery.lookup({
  from: "shopCustomers",
  localField: "customer_id",
  foreignField: "code",
  as: "matches",
})
const storedForeignNameQuery = lookupBound.shopOrders.aggregate()
// @ts-expect-error Foreign fields also use application names.
storedForeignNameQuery.lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "customer_code",
  as: "matches",
})
// @ts-expect-error A widened alias cannot establish a fresh field.
lookupBound.shopOrders.aggregate().lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "matches" as string,
})
// @ts-expect-error Aliases cannot collide with retained application fields.
lookupBound.shopOrders.aggregate().lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "customerId",
})
const mismatchedKindQuery = lookupBound.shopOrders.aggregate()
// @ts-expect-error String and ObjectId join keys must have the same kind.
mismatchedKindQuery.lookup({
  from: "shopCustomers",
  localField: "id",
  foreignField: "code",
  as: "matches",
})
const storedAliasQuery = lookupBound.shopOrders.aggregate()
// @ts-expect-error Aliases cannot collide with retained stored field names.
storedAliasQuery.lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "customer_id",
})
// @ts-expect-error Lookup operands are top-level fields on the current row.
lookupBound.topLevelOnly.aggregate().lookup({
  from: "shopCustomers",
  localField: "details.code",
  foreignField: "code",
  as: "matches",
})
// @ts-expect-error Stored `_id.component` is not an application field path for lookup.
lookupBound.topLevelOnly.aggregate().lookup({
  from: "shopCustomers",
  localField: "_id.component",
  foreignField: "code",
  as: "matches",
})
// @ts-expect-error Lookup operands are top-level fields on the selected definition.
lookupBound.shopOrders.aggregate().lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "optionalDetails.code",
  as: "matches",
})
const dottedForeignDefinition = collection("dotted_foreign", {
  id: objectId("_id"),
  details: object({ code: string() }),
})
const dottedForeignBound = mongoshape(client.db(), {
  schema: { orders, dottedForeignDefinition },
})
// @ts-expect-error Lookup operands are top-level fields on the selected definition.
dottedForeignBound.orders.aggregate().lookup({
  from: "dottedForeignDefinition",
  localField: "customerId",
  foreignField: "details.code",
  as: "matches",
})
const joinAliasUnion =
  Math.random() > 0.5
    ? lookupBound.shopOrders.aggregate().project({ customerId: 1, amount: 1 })
    : lookupBound.shopOrders.aggregate().project({ customerId: 1, buyer: "$amount" })
// @ts-expect-error An output alias must be free on every row alternative.
joinAliasUnion.lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "amount",
})
const incompatibleLookupAlternatives =
  Math.random() > 0.5
    ? lookupBound.shopOrders.aggregate().project({ joinKey: "$customerId" })
    : lookupBound.shopOrders.aggregate().project({ joinKey: "$id" })
// @ts-expect-error Every current-row alternative must agree on the selected lookup key kind.
incompatibleLookupAlternatives.lookup({
  from: "shopCustomers",
  localField: "joinKey",
  foreignField: "code",
  as: "matches",
})
// @ts-expect-error Nested keys under an optional parent are not valid join operands.
lookupBound.shopOrders.aggregate().lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "optionalDetails.code",
  as: "matches",
})
// @ts-expect-error A lookup specification rejects additional own keys.
lookupBound.shopOrders.aggregate().lookup({
  from: "shopCustomers",
  localField: "customerId",
  foreignField: "code",
  as: "matches",
  extra: true,
})
const invalidJoinAlternatives =
  Math.random() > 0.5
    ? ({
        from: "shopCustomers",
        localField: "customerId",
        foreignField: "code",
        as: "matches",
      } as const)
    : ({ from: "shopCustomers", localField: "id", foreignField: "code", as: "wrong" } as const)
// @ts-expect-error Each complete alternative must have a compatible pair.
lookupBound.shopOrders.aggregate().lookup(invalidJoinAlternatives)
void bound.findOne({ id, amount: 1 }, { session: client.startSession() })
void bound.findOne({})
// @ts-expect-error unknown filter key
void bound.findOne({ typo: true })
// @ts-expect-error wrong field value
void bound.findOne({ amount: "one" })
void bound.findOne({ id }, { projection: { amount: 1 } })
const savedFilter = { id, typo: true }
// @ts-expect-error saved filter with an extra key
void bound.findOne(savedFilter)
const savedOptions = {
  session: client.startSession(),
  projection: { amount: 1 as const, typo: 1 as const },
}
// @ts-expect-error saved options with an extra key
void bound.findOne({ id }, savedOptions)
const validSavedFilter = { id, amount: 1 }
const validSavedOptions = { session: client.startSession() }
void bound.findOne(validSavedFilter, validSavedOptions)
declare const branchFilter: { id: typeof id } | { id: typeof id; typo: true }
// @ts-expect-error Extra key on one saved filter union member must be rejected.
void bound.findOne(branchFilter)
declare const branchOptions:
  | { session: ReturnType<typeof client.startSession> }
  | { session: ReturnType<typeof client.startSession>; projection: { amount: 1 } }
void bound.findOne({ id }, branchOptions)
// @ts-expect-error Explicit undefined is not omission when exact optional properties are enabled.
void bound.findOne({ id }, { session: undefined })
// @ts-expect-error A session must be a driver ClientSession.
void bound.findOne({ id }, { session: {} })

const nestedBound = mongoshape(client.db(), {
  schema: {
    orders: collection("orders", {
      id: objectId("_id"),
      shipping: object({ postalCode: string("postal_code") })
        .nullable()
        .optional(),
      addresses: array(object({ postalCode: string("postal_code") })),
      tags: array(string().nullable()).nullable().optional(),
      plainTags: array(string()).optional(),
      note: string().nullable().optional(),
    }),
  },
}).orders
void nestedBound.find({ "shipping.postalCode": "10558" })
const savedPostalFilter = { "shipping.postalCode": "10558" }
void nestedBound.find(savedPostalFilter)
const returnedPostalFilter = (postalCode: string) => ({ "shipping.postalCode": postalCode })
void nestedBound.find(returnedPostalFilter("10558"))
void nestedBound.find({ "shipping.postalCode": { $exists: true } })
void nestedBound.find({ shipping: { $hasValue: true } })
const savedContainsFilter = { tags: { $contains: "sale" } }
void nestedBound.find(savedContainsFilter)
const returnedContainsFilter = (value: string | null) => ({ tags: { $contains: value } })
void nestedBound.find(returnedContainsFilter("sale"))
void nestedBound.find(returnedContainsFilter(null))
const invalidSavedContainsFilter = { tags: { $contains: 42 } }
// @ts-expect-error Saved filters retain element value validation.
void nestedBound.find(invalidSavedContainsFilter)
const returnedInvalidContainsFilter = (value: number) => ({ tags: { $contains: value } })
// @ts-expect-error Returned filters retain element value validation.
void nestedBound.find(returnedInvalidContainsFilter(42))
const optionalAddressBound = mongoshape(client.db(), {
  schema: {
    orders: collection("orders", {
      id: objectId("_id"),
      shipping: object({ postalCode: string("postal_code") }).optional(),
    }),
  },
}).orders

const reportBound = mongoshape(client.db(), {
  schema: {
    orders: collection("report_orders", {
      id: objectId("_id"),
      customerId: string("customer_id"),
      amount: number(),
      status: oneOf(["open", "paid"]),
    }),
  },
}).orders
const paid = reportBound
  .aggregate({ session: client.startSession() })
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })
const allPaid = paid.group({ _id: null, sum: { $sum: "$total" }, customers: { $count: {} } })
const byPriorKey = allPaid.group({ _id: "$_id", total: { $sum: "$sum" } })
type Summary = Awaited<ReturnType<typeof allPaid.toArray>>[number]
declare const summary: Summary
const summaryKey: null = summary._id
const summarySum: number = summary.sum
const summaryCustomers: number = summary.customers
void [summaryKey, summarySum, summaryCustomers]
type SummaryRowIsExact = GroupEqual<Summary, { _id: null; sum: number; customers: number }>
const summaryRowIsExact: SummaryRowIsExact = true
void summaryRowIsExact
const summaryRows = await allPaid.toArray()
type SummaryArrayRowIsExact = GroupEqual<
  (typeof summaryRows)[number],
  { _id: null; sum: number; customers: number }
>
const summaryArrayRowIsExact: SummaryArrayRowIsExact = true
void summaryArrayRowIsExact
for await (const summaryAsyncRow of allPaid) {
  type SummaryAsyncRowIsExact = GroupEqual<
    typeof summaryAsyncRow,
    { _id: null; sum: number; customers: number }
  >
  const summaryAsyncRowIsExact: SummaryAsyncRowIsExact = true
  void summaryAsyncRowIsExact
}
// @ts-expect-error A literal-null key accepts only null.
allPaid.match({ _id: "not null" })
declare const priorGroup: Awaited<ReturnType<typeof byPriorKey.toArray>>[number]
const priorKey: null = priorGroup._id
void priorKey
const postalGroupBound = mongoshape(client.db(), {
  schema: {
    orders: collection("postal_group_orders", {
      id: objectId("_id"),
      shipping: object({ postalCode: string("postal_code").optional() })
        .nullable()
        .optional(),
      tags: array(string()).optional(),
    }),
  },
}).orders
const postalGroups = postalGroupBound
  .aggregate()
  .group({ _id: "$shipping.postalCode", rows: { $count: {} } })
declare const postalGroup: Awaited<ReturnType<typeof postalGroups.toArray>>[number]
const nullablePostalKey: string | null = postalGroup._id
const rowCount: number = postalGroup.rows
void [nullablePostalKey, rowCount]
type GroupEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type PostalGroupRowIsExact = GroupEqual<typeof postalGroup, { _id: string | null; rows: number }>
const postalGroupRowIsExact: PostalGroupRowIsExact = true
void postalGroupRowIsExact
const nullableKeyChoice: "$shipping.postalCode" | null =
  Math.random() > 0.5 ? "$shipping.postalCode" : null
const unionKeyGroups = postalGroupBound
  .aggregate()
  .group({ _id: nullableKeyChoice, rows: { $count: {} } })
type UnionKeyRow = Awaited<ReturnType<typeof unionKeyGroups.toArray>>[number]
const unionKeyRowIsExact: GroupEqual<UnionKeyRow, { _id: string | null; rows: number }> = true
void unionKeyRowIsExact
const postalRows = await postalGroups.toArray()
type PostalArrayRowIsExact = GroupEqual<
  (typeof postalRows)[number],
  { _id: string | null; rows: number }
>
const postalArrayRowIsExact: PostalArrayRowIsExact = true
void postalArrayRowIsExact
for await (const postalAsyncRow of postalGroups) {
  type PostalAsyncRowIsExact = GroupEqual<
    typeof postalAsyncRow,
    { _id: string | null; rows: number }
  >
  const postalAsyncRowIsExact: PostalAsyncRowIsExact = true
  void postalAsyncRowIsExact
}
postalGroupBound.aggregate().group({ _id: null })
const literalGroups = reportBound.aggregate().group({ _id: "$status", rows: { $count: {} } })
declare const literalGroup: Awaited<ReturnType<typeof literalGroups.toArray>>[number]
const statusKey: "open" | "paid" = literalGroup._id
void statusKey
const invalidSumAlternatives =
  Math.random() > 0.5 ? ({ $sum: "$amount" } as const) : ({ $sum: "$status" } as const)
// @ts-expect-error Every possible accumulator path must be numeric.
reportBound.aggregate().group({ _id: null, total: invalidSumAlternatives })
const invalidCountAlternatives =
  Math.random() > 0.5 ? ({ $count: {} } as const) : ({ $count: { extra: true } } as const)
// @ts-expect-error Every possible count accumulator must be an empty object.
reportBound.aggregate().group({ _id: null, rows: invalidCountAlternatives })
const mixedInvalidAccumulator =
  Math.random() > 0.5 ? ({ $sum: "$amount" } as const) : ({ $count: { extra: true } } as const)
// @ts-expect-error Every accumulator alternative must be valid.
reportBound.aggregate().group({ _id: null, total: mixedInvalidAccumulator })
// @ts-expect-error $count accepts only an empty object.
postalGroupBound.aggregate().group({ _id: null, rows: { $count: { extra: true } } })
// @ts-expect-error $count accepts only an empty object.
postalGroupBound.aggregate().group({ _id: null, rows: { $count: 1 } })
// @ts-expect-error Every output alias must have a supported accumulator.
postalGroupBound.aggregate().group({ _id: null, rows: undefined })
// @ts-expect-error Output aliases cannot start with a dollar sign.
postalGroupBound.aggregate().group({ _id: null, $bad: { $count: {} } })
// @ts-expect-error Output aliases cannot contain dots.
postalGroupBound.aggregate().group({ _id: null, "a.b": { $count: {} } })
// @ts-expect-error A document cannot be used as a group key.
postalGroupBound.aggregate().group({ _id: "$shipping", rows: { $count: {} } })
// @ts-expect-error An array cannot be used as a group key.
postalGroupBound.aggregate().group({ _id: "$tags", rows: { $count: {} } })
const requiredPostalBound = mongoshape(client.db(), {
  schema: {
    orders: collection("required_postal_group_orders", {
      id: objectId("_id"),
      postalCode: string("postal_code"),
    }),
  },
}).orders
const namedPostalKey = requiredPostalBound.aggregate().group({
  _id: { postalCode: "$postalCode" },
  rows: { $count: {} },
})
type NamedPostalRow = InferQueryRow<typeof namedPostalKey>
const namedPostalRowExact: GroupEqual<
  NamedPostalRow,
  { _id: { postalCode: string }; rows: number }
> = true
void [namedPostalKey, namedPostalRowExact]
const namedKeyAlternatives =
  Math.random() > 0.5
    ? ({ _id: { customer: "$customerId" } } as const)
    : ({ _id: { state: "$status" } } as const)
const namedKeyBranches = reportBound.aggregate().group(namedKeyAlternatives)
type NamedKeyBranchesRow = InferQueryRow<typeof namedKeyBranches>
const namedKeyBranchesExact: GroupEqual<
  NamedKeyBranchesRow,
  { _id: { customer: string } } | { _id: { state: "open" | "paid" } }
> = true
void namedKeyBranchesExact
const bsonKeyBound = mongoshape(client.db(), {
  schema: {
    events: collection("named_bson_group_events", {
      id: objectId("_id"),
      happenedAt: date("happened_at"),
    }),
  },
}).events
const bsonNamedGroups = bsonKeyBound.aggregate().group({
  _id: { record: "$id", happened: "$happenedAt" },
})
type BsonNamedGroupRow = InferQueryRow<typeof bsonNamedGroups>
const bsonNamedGroupExact: GroupEqual<
  BsonNamedGroupRow,
  { _id: { record: ObjectId; happened: Date } }
> = true
void bsonNamedGroupExact
const widenedNamedKey = { _id: { customer: "$customerId" as string } }
// @ts-expect-error A widened component reference is not a checked field path.
reportBound.aggregate().group(widenedNamedKey)
// @ts-expect-error Named group keys cannot include an optional path.
postalGroupBound.aggregate().group({ _id: { postalCode: "$shipping.postalCode" } })
// @ts-expect-error Named group key aliases cannot contain dots.
reportBound.aggregate().group({ _id: { "bad.name": "$customerId" } })
// @ts-expect-error Named group key aliases cannot be empty.
reportBound.aggregate().group({ _id: { "": "$customerId" } })
// @ts-expect-error Named group key aliases cannot start with a dollar sign.
reportBound.aggregate().group({ _id: { $bad: "$customerId" } })
// @ts-expect-error Named group key aliases cannot contain NUL.
reportBound.aggregate().group({ _id: { ["bad\0name"]: "$customerId" } })
const symbolGroupKey = Symbol("customer")
// @ts-expect-error Named group key aliases must be strings.
reportBound.aggregate().group({ _id: { [symbolGroupKey]: "$customerId" } })
declare const broadGroupKeyRecord: Record<string, "$customerId">
// @ts-expect-error Named group keys cannot use a broad string index signature.
reportBound.aggregate().group({ _id: broadGroupKeyRecord })
reportBound.aggregate().group({ _id: { ["__proto__"]: "$customerId" } })
// @ts-expect-error Computed keys are not supported.
postalGroupBound.aggregate().group({ _id: { $literal: "10558" } })
const decimalBound = mongoshape(client.db(), {
  schema: {
    orders: collection("decimal_group_orders", {
      id: objectId("_id"),
      total: decimal128(),
      maybeTotal: decimal128().nullable(),
      optionalTotal: decimal128().optional(),
    }),
  },
}).orders
decimalBound.aggregate().group({ _id: null, total: { $sum: "$total" } })
// @ts-expect-error Decimal128 sum requires a non-nullable path.
decimalBound.aggregate().group({ _id: null, total: { $sum: "$maybeTotal" } })
const nullableDecimalGroups = decimalBound.aggregate().group({ _id: "$optionalTotal" })
// @ts-expect-error An optional Decimal128 group key remains nullable when regrouped.
nullableDecimalGroups.group({ _id: "$_id", total: { $sum: "$_id" } })
const nullableDecimalParent = mongoshape(client.db(), {
  schema: {
    orders: collection("nested_decimal_group_orders", {
      id: objectId("_id"),
      details: object({ amount: decimal128() }).nullable(),
    }),
  },
}).orders
// @ts-expect-error Decimal128 sum requires required, non-nullable ancestors.
nullableDecimalParent.aggregate().group({ _id: null, total: { $sum: "$details.amount" } })
// @ts-expect-error Group keys must be a scalar field reference or null.
reportBound.aggregate().group({ _id: "$status.length", count: { $count: {} } })
const returnedCustomerGroup = () =>
  ({
    _id: "$customerId",
    total: { $sum: "$amount" },
  }) as const
reportBound.aggregate().group(returnedCustomerGroup())
const returnedGroupAlternatives = (customer: boolean) =>
  customer
    ? ({ _id: "$customerId", customerTotal: { $sum: "$amount" } } as const)
    : ({ _id: "$status", orderCount: { $count: {} } } as const)
const savedGroupAlternatives = returnedGroupAlternatives(true)
const groupedAlternatives = reportBound.aggregate().group(savedGroupAlternatives)
type GroupAlternativeRow = Awaited<ReturnType<typeof groupedAlternatives.toArray>>[number]
type ExpectedGroupAlternatives =
  | { _id: string; customerTotal: number }
  | { _id: "open" | "paid"; orderCount: number }
const groupAlternativesAreExact: GroupEqual<GroupAlternativeRow, ExpectedGroupAlternatives> = true
void groupAlternativesAreExact
// @ts-expect-error Each later stage must be valid for every group alternative.
groupedAlternatives.match({ customerTotal: { $gte: 0 } })
const widenedCustomerGroup = (reference: string) => ({
  _id: reference,
  total: { $sum: "$amount" },
})
// @ts-expect-error a widened group reference is rejected at the group call.
reportBound.aggregate().group(widenedCustomerGroup("$customerId"))
const atLeast = { total: { $gte: 100 } } as const
const qualifying = paid.match(atLeast)
type IsAny<Value> = 0 extends 1 & Value ? true : false
type ReportTotalIsAny = IsAny<Awaited<ReturnType<typeof qualifying.toArray>>[number]["total"]>
const reportTotalIsNotAny: ReportTotalIsAny extends false ? true : never = true
void reportTotalIsNotAny
// @ts-expect-error a possibly absent first result must be checked before accessing fields.
void (await qualifying.toArray())[0].total
// @ts-expect-error total does not exist until the group stage.
reportBound.aggregate().match(atLeast)
// @ts-expect-error a report output key is not a source collection field.
reportBound.find({ total: 100 })
// @ts-expect-error unknown report source field.
reportBound.find({ unknownSourceField: 100 })
async function checkReportTypes() {
  const rows = await qualifying.toArray()
  const first = rows[0]
  if (first) {
    const customer: string = first._id
    const total: number = first.total
    void customer
    void total
  }
  for await (const row of qualifying) {
    const customer: string = row._id
    const total: number = row.total
    void customer
    void total
  }
}
void checkReportTypes
// @ts-expect-error status is no longer available after grouping.
paid.match({ status: "paid" })
// @ts-expect-error the group reference must retain its literal field path.
reportBound.aggregate().group({ _id: "$notAField", total: { $sum: "$amount" } })
void optionalAddressBound.find({ shipping: { $hasValue: true } })
void nestedBound.find({ shipping: null })
void nestedBound.find({ shipping: { $ne: null } })
// @ts-expect-error Embedded documents cannot be compared as whole values.
void nestedBound.find({ shipping: { postalCode: "10558" } })
void nestedBound.find({ tags: { $isNull: true } })
void nestedBound.find({ note: { $isNull: true } })
void nestedBound.find({ tags: { $contains: null } })
void nestedBound.find({ note: null })
void nestedBound.find({ tags: { $exists: false } })
// @ts-expect-error Stored field names cannot replace application field paths.
void nestedBound.find({ "shipping_address.postal_code": "10558" })
// @ts-expect-error A mixed application and stored path is not a declared field path.
void nestedBound.find({ "shipping.postal_code": "10558" })
// @ts-expect-error A path cannot cross an array or use a numeric array index.
void nestedBound.find({ "tags.0": null })
// @ts-expect-error A path cannot cross an array of embedded documents.
void nestedBound.find({ "addresses.postalCode": "10558" })
// @ts-expect-error Non-nullable fields do not accept null comparisons.
void nestedBound.find({ "shipping.postalCode": null })
// @ts-expect-error Use $isNull to match a null array.
void nestedBound.find({ tags: null })
// @ts-expect-error Non-nullable embedded documents do not accept null comparisons.
void optionalAddressBound.find({ shipping: null })
// @ts-expect-error Non-nullable fields do not support $isNull.
void nestedBound.find({ "shipping.postalCode": { $isNull: true } })
// @ts-expect-error $isNull only accepts the literal true flag.
void nestedBound.find({ tags: { $isNull: false } })
// @ts-expect-error $hasValue only accepts the literal true flag.
void nestedBound.find({ shipping: { $hasValue: false } })
// @ts-expect-error Array membership validates the element type.
void nestedBound.find({ tags: { $contains: 42 } })
// @ts-expect-error A non-nullable array element cannot be matched against null.
void nestedBound.find({ plainTags: { $contains: null } })
// @ts-expect-error Array membership does not accept a whole embedded document.
void nestedBound.find({ tags: { $contains: { value: "x" } } })
// @ts-expect-error Array membership does not compare an embedded document as a whole.
void nestedBound.find({ addresses: { $contains: { postalCode: "x" } } })
// @ts-expect-error Array membership does not accept nested element paths.
void nestedBound.find({ tags: { $contains: { $eq: null } } })
// @ts-expect-error $contains is only available for arrays.
void nestedBound.find({ note: { $contains: "x" } })
// @ts-expect-error collection instances are not fields
collection("bad", { id: orders })
// @ts-expect-error spreading a collection does not create a collection definition
mongoshape(client.db(), { schema: { fake: { ...orders } } })
// @ts-expect-error explicit duplicate stored names include an unmapped sibling
collection("bad", { id: objectId("_id"), label: string("value"), value: number() })
