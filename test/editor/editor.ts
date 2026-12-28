import { MongoClient, ObjectId } from "mongodb"
import {
  collection,
  type InferQueryRow,
  array,
  date,
  InferCollectionSelect,
  mongoshape,
  number,
  object,
  objectId,
  oneOf,
  string,
} from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]),
  tags: array(oneOf(["sale", "vip"])),
  placedAt: date(),
  shipping: object("shipping_address", { postalCode: string("postal_code"), city: string() })
    .nullable()
    .optional(),
})
const bound = mongoshape(new MongoClient("mongodb://127.0.0.1:27017").db(), {
  schema: { shopOrders: orders },
}).shopOrders
const lookupCustomers = collection("customers", {
  id: objectId("_id"),
  code: string("customer_code"),
  displayName: string("display_name"),
  profile: object("profile_doc", { label: string("full_label") }),
})
const lookupBound = mongoshape(new MongoClient("mongodb://127.0.0.1:27017").db(), {
  schema: { shopOrders: orders, shopCustomers: lookupCustomers },
})
lookupBound.shopOrders.aggregate().lookup({
  from: "/*completion:lookupSchema*/shopCustomers",
  localField: "/*completion:lookupLocal*/customerId",
  foreignField: "/*completion:lookupForeign*/code",
  as: "matches",
})
const reshapedLookup = lookupBound.shopOrders.aggregate().project({ buyer: "$customerId" }).lookup({
  from: "/*completion:reshapedLookupSchema*/shopCustomers",
  localField: "/*completion:reshapedLookupLocal*/buyer",
  foreignField: "/*completion:reshapedLookupForeign*/code",
  as: "matches",
})
reshapedLookup.match({ id: new ObjectId() /*completion:reshapedLookupRow*/ })
reshapedLookup.match({ buyer: "Ada" })
reshapedLookup.match({
  matches: { $elemMatch: { code: "c1" /*completion:reshapedLookupElement*/ } },
})
reshapedLookup.match({ matches: { $elemMatch: { displayName: "Ada" } } })
reshapedLookup.unwind("$matches").sort({ buyer: 1 /*completion:reshapedLookupUnwound*/ })
reshapedLookup.unwind("$matches").sort({ "matches.displayName": 1 })
const taggedOrders = collection("tagged-orders", {
  id: objectId("_id"),
  tags: array(oneOf(["sale", "vip"]).nullable())
    .nullable()
    .optional(),
})
const taggedBound = mongoshape(new MongoClient("mongodb://127.0.0.1:27017").db(), {
  schema: { taggedOrders },
}).taggedOrders
const updateTagsBound = mongoshape(new MongoClient("mongodb://127.0.0.1:27017").db(), {
  schema: {
    updateTags: collection("update-tags", {
      id: objectId("_id"),
      tags: array(oneOf(["sale", "vip"])),
      labels: array(oneOf(["hot", "cold", ""])),
      status: oneOf(["open", "paid", ""]),
      amount: number(),
      quantity: number(),
      note: string().optional(),
      memo: string().optional(),
    }),
  },
}).updateTags
updateTagsBound.insertOne({
  id: new ObjectId(),
  tags: ["sale"],
  labels: ["hot"],
  amount: 1,
  quantity: 1,
  status: "/*completion:insertChoice*/open",
})
updateTagsBound.updateOne(
  { id: new ObjectId() },
  {
    /*completion:updateOperator*/ $set: { status: "open" },
  },
)
updateTagsBound.updateOne({ id: new ObjectId() }, { $unset: { /*completion:unsetPath*/ memo: 1 } })
updateTagsBound.updateOne({ id: new ObjectId() }, { $inc: { /*completion:incPath*/ quantity: 1 } })
updateTagsBound.updateOne(
  { id: new ObjectId() },
  { $push: { /*completion:pushPath*/ labels: "hot" } },
)
updateTagsBound.updateOne(
  { id: new ObjectId() },
  { $addToSet: { /*completion:addToSetPath*/ labels: "hot" } },
)
updateTagsBound.updateOne({ id: new ObjectId() }, { $set: { /*completion:setPath*/ amount: 1 } })
updateTagsBound.updateOne(
  { id: new ObjectId() },
  { /*completion:updateOperatorSecond*/ $unset: { memo: 1 } },
)
updateTagsBound.updateOne(
  { id: new ObjectId() },
  { $addToSet: { labels: "/*completion:addToSetValue*/hot" } },
)
taggedBound.find({/*completion:arrayField*/})
taggedBound.find({
  tags: { /*completion:arrayOperators*/ $contains: "/*completion:arrayChoice*/sale" },
})
taggedBound.find({ tags: { $all: ["sale"], $size: 2 } })
const addressBound = mongoshape(new MongoClient("mongodb://127.0.0.1:27017").db(), {
  schema: {
    orders: collection("orders", {
      id: objectId("_id"),
      addresses: array(
        object({
          country: oneOf(["GR", "US"]),
          postalCode: string("postal_code").nullable(),
          priority: number(),
          nested: object({ code: string() }),
          aliases: array(string()),
        }),
      ),
    }),
  },
}).orders
addressBound.find({ addresses: { /*completion:elementOperator*/ $size: 2 } })
addressBound.find({
  addresses: {
    $elemMatch: {
      /*completion:elementFieldWithContainers*/ postalCode: {
        $eq: "10558" /*completion:elementCondition*/,
      },
    },
  },
})
addressBound.find({
  addresses: {
    $elemMatch: { /*completion:elementField*/ postalCode: "10558" },
  },
})
addressBound.find({ addresses: { $elemMatch: { country: "/*completion:elementChoice*/GR" } } })
type Order = InferCollectionSelect<typeof orders>

const inlineFilter = bound.find({ status: "paid" /*completion:inline*/ })
const savedFilter = { status: "paid" } satisfies Partial<Order>
const savedQuery = bound.find(savedFilter)
bound.find(savedFilter /*completion:saved*/)
const returnedFilter = (status: "open" | "paid") => ({ status })
const returnedQuery = bound.find(returnedFilter("paid"))
bound.find(returnedFilter("paid") /*completion:returned*/)

bound.find({ statuz: "paid", customerId: "c1" })
const misspelledFilter = { status: "paid", statuz: "paid" }
bound.find(misspelledFilter)
const widenedFilter = (status: string) => ({ status })
bound.find(widenedFilter("paid"))

const paidTotals = () =>
  bound
    .aggregate()
    .match({ status: "paid" })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
type EditorPaidTotalRow = InferQueryRow<ReturnType<typeof paidTotals>>
declare const editorPaidTotalRow: EditorPaidTotalRow
void editorPaidTotalRow./*completion:inferredQueryRow*/ total
// @ts-expect-error The public helper rejects values without both query consumers.
type EditorInvalidQueryRow = InferQueryRow<Promise<{ total: number }>>
void (null as unknown as EditorInvalidQueryRow)
const inlineTotals = bound
  .aggregate()
  .match({ status: "paid" })
  .group({ _id: "$customerId", total: { $sum: "$amount" } })
inlineTotals.match({/*completion:inlinePipeline*/})
inlineTotals.sort({ _id: 1 /*completion:groupedSort*/ })
paidTotals().match({/*completion:returnedPipeline*/})
const grouped = paidTotals()
grouped.match({/*completion:grouped*/})
grouped.match({ status: "paid" })
grouped.project({ _id: 0, customerId: "$_id", total: 1 }).match({/*completion:projected*/})
const renamed = grouped.project({ _id: 0, customerId: "$_id", total: 1 })
renamed.match({/*completion:renamed*/})
renamed.match({ _id: "c1" })
const namedGrouped = bound
  .aggregate()
  .group({ _id: { customer: "$customerId", state: "$status" }, total: { $sum: "$amount" } })
// @ts-expect-error The stored customer_id name is not an application key component.
namedGrouped.sort({ /*completion:namedKeyChild*/ "_id.customer_id": 1 })
const widenedGroup = { _id: "$customerId", total: { $sum: "$amount" } }
bound.aggregate().group(widenedGroup)
bound.aggregate().group({ _id: null, latest: { $max: "$p/*completion:extremaDatePath*/lacedAt" } })
bound.aggregate().group({ _id: null, low: { $min: "$a/*completion:extremaAmountPath*/mount" } })
bound.aggregate().group({
  _id: null,
  mean: { /*completion:averageOperator*/ $avg: "$a/*completion:averageAmountPath*/mount" },
})

const copiedAddress = bound.aggregate().project({ id: 0, destination: "$shipping" })
copiedAddress.match({/*completion:copied*/})
copiedAddress.match({ "destination.city": "Athens" })

addressBound
  .aggregate()
  .unwind("$addresses")
  .sort({ /*completion:unwoundElementField*/ "addresses.postalCode": 1 })

bound.updateOne({ id: new ObjectId() }, { $set: { "shipping.postalCode": "10558" } })
const missingGuardFilter = { id: new ObjectId() } as const
bound.updateOne(missingGuardFilter, { $set: { "shipping.postalCode": "11527" } })
const returnedMissingGuardFilter = () => ({ id: new ObjectId() }) as const
bound.updateMany(returnedMissingGuardFilter(), { $set: { "shipping.postalCode": "10001" } })
const withAddress = () => ({ shipping: { $ne: null } })
bound.updateOne(
  { id: new ObjectId(), ...withAddress() },
  { $set: { "shipping.postalCode": "10558" } },
)
bound.updateOne({ id: new ObjectId() }, { $push: { tags: "/*completion:pushValue*/sale" } })
bound.deleteOne({ status: "open" /*completion:deleteOneFilter*/ })
bound.deleteMany({/*completion:deleteManyFilter*/})

void [inlineFilter, savedQuery, returnedQuery, renamed, copiedAddress]
