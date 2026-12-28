import { Binary, Decimal128, MongoClient, ObjectId, UUID } from "mongodb"
import {
  binary,
  collection,
  decimal128,
  date,
  mongoshape,
  number,
  objectId,
  oneOf,
  string,
  uuid,
} from "mongoshape"
import type { Db } from "mongodb"
import type { InferQueryRow } from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  status: oneOf(["open", "paid"]),
  amount: number(),
  placedAt: date(),
})

function checkPaidOrderTypes(nativeDb: Db) {
  const bound = mongoshape(nativeDb, { schema: { orders } }).orders
  const totals = bound
    .aggregate()
    .match({ status: "paid" })
    .group({
      _id: "$customerId",
      total: { $sum: "$amount" },
      mean: { $avg: "$amount" },
      low: { $min: "$amount" },
      high: { $max: "$amount" },
      latest: { $max: "$placedAt" },
    })
    .match({ total: { $gte: 100 } })
  const rowsPromise = totals.toArray()
  type Equal<A, B> =
    (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
  const exactRows: Equal<
    InferQueryRow<typeof totals>[],
    { _id: string; total: number; mean: number; low: number; high: number; latest: Date }[]
  > = true
  const exactPromiseRows: Equal<
    Awaited<typeof rowsPromise>,
    { _id: string; total: number; mean: number; low: number; high: number; latest: Date }[]
  > = true
  void [exactRows, exactPromiseRows]
  // @ts-expect-error Grouped rows discard source fields.
  void totals.match({ status: "paid" })
}
void checkPaidOrderTypes

const uri = process.env.MONGODB_URI
if (uri === undefined) throw new Error("MONGODB_URI is required")
const client = new MongoClient(uri)
const databaseName = `mongoshape_paid_orders_${new ObjectId().toHexString()}`
await client.connect()
try {
  const database = client.db(databaseName)
  const id = () => new ObjectId()
  await database.collection("orders").insertMany([
    {
      _id: id(),
      customer_id: "c1",
      status: "paid",
      amount: 65,
      placedAt: new Date("2026-01-02T00:00:00.000Z"),
    },
    {
      _id: id(),
      customer_id: "c1",
      status: "paid",
      amount: 45,
      placedAt: new Date("2026-01-03T00:00:00.000Z"),
    },
    {
      _id: id(),
      customer_id: "c2",
      status: "paid",
      amount: 65,
      placedAt: new Date("2026-01-02T00:00:00.000Z"),
    },
    {
      _id: id(),
      customer_id: "c2",
      status: "open",
      amount: 45,
      placedAt: new Date("2026-01-04T00:00:00.000Z"),
    },
  ])
  const bound = mongoshape(database, { schema: { orders } }).orders
  const rows = await bound
    .aggregate()
    .match({ status: "paid" })
    .group({
      _id: "$customerId",
      total: { $sum: "$amount" },
      mean: { $avg: "$amount" },
      low: { $min: "$amount" },
      high: { $max: "$amount" },
      latest: { $max: "$placedAt" },
    })
    .match({ total: { $gte: 100 } })
    .toArray()
  if (
    rows.length !== 1 ||
    rows[0]?._id !== "c1" ||
    rows[0].total !== 110 ||
    rows[0].mean !== 55 ||
    rows[0].low !== 45 ||
    rows[0].high !== 65 ||
    rows[0].latest?.toISOString() !== "2026-01-03T00:00:00.000Z"
  )
    throw new Error("paid-order totals did not match the acceptance example")

  const bsonOrders = collection("bson-orders", {
    id: objectId("_id"),
    price: decimal128(),
    payload: binary(),
    token: uuid(),
  })
  const bsonBound = mongoshape(database, { schema: { bsonOrders } }).bsonOrders
  const bsonId = new ObjectId()
  const price = Decimal128.fromString("12.50")
  const payload = new Binary(Buffer.from([0, 1, 2]))
  const token = new UUID()
  await bsonBound.insertOne({ id: bsonId, price, payload, token })
  const direct = await database.collection("bson-orders").findOne({ _id: bsonId })
  const typed = await bsonBound.findOne({ id: bsonId })
  if (
    direct === null ||
    !(direct?._id instanceof ObjectId) ||
    !(direct.price instanceof Decimal128) ||
    !(direct.payload instanceof Binary) ||
    !(direct.token instanceof UUID) ||
    typed === null ||
    !direct._id.equals(bsonId) ||
    direct.price.toString() !== price.toString() ||
    Buffer.compare(Buffer.from(direct.payload.buffer), Buffer.from(payload.buffer)) !== 0 ||
    direct.token.toHexString() !== token.toHexString() ||
    !typed.id.equals(bsonId) ||
    !(typed.id instanceof ObjectId) ||
    !(typed.price instanceof Decimal128) ||
    !(typed.payload instanceof Binary) ||
    !(typed.token instanceof UUID) ||
    typed.price.toString() !== price.toString() ||
    Buffer.compare(Buffer.from(typed.payload.buffer), Buffer.from(payload.buffer)) !== 0 ||
    typed.token.toHexString() !== token.toHexString()
  )
    throw new Error("BSON values did not round-trip through the application's driver")
} finally {
  await client.db(databaseName).dropDatabase()
  await client.close()
}
