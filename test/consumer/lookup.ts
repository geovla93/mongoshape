import { MongoClient, ObjectId } from "mongodb"
import { collection, mongoshape, number, objectId, string } from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number()
})
const uri = process.env.MONGODB_URI
if (uri === undefined) throw new Error("MONGODB_URI is required")
const client = new MongoClient(uri)
await client.connect()
const databaseName = `mongoshape_issue18_${new ObjectId().toHexString()}`
try {
  const nativeDb = client.db(databaseName)
  const bound = mongoshape(nativeDb, { schema: { shopOrders: orders } })
  const id = new ObjectId()
  await nativeDb.collection("orders").deleteMany({ _id: id })
  await nativeDb.collection("orders").insertOne({ _id: id, customer_id: "c1", amount: 45 })
  const row = await bound.shopOrders.findOne({ id })
  if (row === null || row.id.toHexString() !== id.toHexString() || row.customerId !== "c1" || row.amount !== 45) {
    throw new Error("lookup did not return the expected order")
  }
  const missing = await bound.shopOrders.findOne({ id: new ObjectId() })
  if (missing !== null) throw new Error("missing order should return null")
} finally {
  await client.db(databaseName).dropDatabase()
  await client.close()
}
