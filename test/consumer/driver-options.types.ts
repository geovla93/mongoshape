import { collection, mongoshape, objectId, string } from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
})
const bound = mongoshape({ collection: () => ({}) } as never, { schema: { orders } }).orders

void bound.find({}, { hint: { customerId: 1 }, maxTimeMS: 100, batchSize: 10, allowDiskUse: true })
void bound.findOne({}, { hint: "orders_by_customer", collation: { locale: "en" } })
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
// @ts-expect-error hint paths must be declared scalar fields.
void bound.find({}, { hint: { missing: 1 } })
