import { array, collection, mongoshape, object, objectId, string } from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  tags: array(string()).optional(),
  shipping: object("shipping_address", { postalCode: string("postal_code") }).optional(),
})
const bound = mongoshape({ collection: () => ({}) } as never, { schema: { orders } }).orders

void bound.find({}, { hint: { customerId: 1 }, maxTimeMS: 100, batchSize: 10 })
void bound.find({}, { hint: { customerId: "hashed" } })
void bound.find({}, { hint: { tags: 1 } })
void bound.findOne({}, { hint: { shipping: "2dsphere" } })
void bound.findOne({}, { hint: "orders_by_customer", collation: { locale: "en" } })
void bound.findOne({}, { sort: { customerId: 1 }, allowDiskUse: true })
declare const useDiskForSort: boolean
void bound.find({}, { sort: { customerId: 1 }, allowDiskUse: useDiskForSort })
void bound.find({}, { maxTimeMS: 2_147_483_647 })
void bound.insertOne({ customerId: "c1" }, { maxTimeMS: 100 })
void bound.countDocuments({}, { hint: { customerId: 1 }, allowDiskUse: true })
void bound.updateOne(
  { id: { $exists: true } },
  { $set: { customerId: "c1" } },
  { hint: { customerId: 1 } },
)
void bound
  .aggregate({ hint: { customerId: 1 }, batchSize: 10, allowDiskUse: true })
  .match({ customerId: "c1" })
// @ts-expect-error batchSize is cursor-only and update does not expose it.
void bound.updateOne({ id: { $exists: true } }, { $set: { customerId: "c1" } }, { batchSize: 10 })
// @ts-expect-error hint paths must be declared fields.
void bound.find({}, { hint: { missing: 1 } })
// @ts-expect-error allowDiskUse requires a blocking find sort.
void bound.find({}, { allowDiskUse: true })
// @ts-expect-error allowDiskUse requires a blocking findOne sort.
void bound.findOne({}, { allowDiskUse: true })
// @ts-expect-error allowDiskUse requires a sort even when false.
void bound.find({}, { allowDiskUse: false })
// @ts-expect-error allowDiskUse cannot be undefined to bypass its sort requirement.
void bound.findOne({}, { sort: { customerId: 1 }, allowDiskUse: undefined })
// @ts-expect-error hint objects must be nonempty.
void bound.find({}, { hint: {} })
// @ts-expect-error all hint keys must be declared.
void bound.find({}, { hint: { customerId: 1, missing: 1 } })
// @ts-expect-error text key hints are not supported by MongoDB find commands.
void bound.find({}, { hint: { customerId: "text" } })
// @ts-expect-error literal index names cannot be empty.
void bound.find({}, { hint: "" })
// @ts-expect-error maxTimeMS must be a nonnegative integer within the server limit.
void bound.find({}, { maxTimeMS: -1 })
// @ts-expect-error maxTimeMS cannot be fractional.
void bound.find({}, { maxTimeMS: 1.5 })
// @ts-expect-error maxTimeMS cannot exceed the server limit.
void bound.find({}, { maxTimeMS: 2_147_483_648 })
// @ts-expect-error batchSize cannot be negative.
void bound.find({}, { batchSize: -1 })
// @ts-expect-error batchSize cannot be fractional.
void bound.find({}, { batchSize: 1.5 })
// @ts-expect-error aggregate batchSize cannot be negative.
void bound.aggregate({ batchSize: -1 })
// @ts-expect-error aggregate batchSize cannot be fractional.
void bound.aggregate({ batchSize: 1.5 })
