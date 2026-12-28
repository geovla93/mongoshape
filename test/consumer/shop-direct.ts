import { MongoClient, ObjectId } from "mongodb"

const uri = process.env.MONGODB_URI
const databaseName = process.env.SHOP_DATABASE
if (!uri || !databaseName) throw new Error("MONGODB_URI and SHOP_DATABASE are required")
if (process.argv[2] === "--drop" && !databaseName.startsWith("mongoshape_existing_shop_"))
  throw new Error("Refusing to drop a database outside the existing shop test prefix")
const client = new MongoClient(uri)
await client.connect()
try {
  if (process.argv[2] === "--drop") {
    await client.db(databaseName).dropDatabase()
    process.exitCode = 0
  } else {
    const orders = client.db(databaseName).collection("orders")
    const ids = [
      new ObjectId("000000000000000000000011"),
      new ObjectId("000000000000000000000012"),
      new ObjectId("000000000000000000000013"),
      new ObjectId("000000000000000000000014"),
    ] as const
    if (process.argv[2] !== "--verify")
      await orders.insertMany([
        { _id: ids[0], customer_id: "c2", status: "open", amount: 45 },
        {
          _id: ids[1],
          customer_id: "c3",
          status: "open",
          amount: 30,
          shipping_address: { postal_code: "10558" },
        },
        { _id: ids[2], customer_id: "c1", status: "paid", amount: 65, shipping_address: null },
        { _id: ids[3], customer_id: "c1", status: "open", amount: "45", shipping_address: null },
      ])
    const first = await orders.findOne({ _id: ids[0] })
    if (first?.customer_id !== "c2" || first.amount !== 45 || "shipping_address" in first)
      throw new Error("direct driver baseline returned an unexpected first order")
    if ((await orders.countDocuments({ status: "open" })) !== 3)
      throw new Error("direct driver baseline returned an unexpected open-order count")
    if ((await orders.countDocuments({})) !== 4)
      throw new Error("direct driver baseline returned an unexpected order count")
  }
} finally {
  await client.close()
}
