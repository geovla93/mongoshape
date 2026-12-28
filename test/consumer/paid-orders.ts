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

  const contractOrders = collection("installed-contract-orders", {
    id: objectId("_id"),
    customerId: string("customer_id"),
    status: oneOf(["open", "paid"]),
    amount: number(),
  })
  const contractCustomers = collection("installed-contract-customers", {
    id: objectId("_id"),
    code: string("customer_code"),
    label: string("display_name"),
  })
  const contract = mongoshape(database, {
    schema: { contractOrders, contractCustomers },
  })
  const contractNative = database.collection("installed-contract-orders")
  const customerOne = new ObjectId()
  const customerTwo = new ObjectId()
  await contract.contractCustomers.insertMany([
    { id: customerOne, code: "c1", label: "Ada" },
    { id: customerTwo, code: "c2", label: "Lin" },
  ])
  const firstContractId = await contract.contractOrders.insertOne({
    customerId: "c1",
    status: "paid",
    amount: 10,
  })
  const batchIds = await contract.contractOrders.insertMany([
    { customerId: "c1", status: "paid", amount: 15 },
    { customerId: "c2", status: "open", amount: 5 },
  ])
  const insertedNative = await contractNative
    .find({ _id: { $in: [firstContractId, ...batchIds] } })
    .sort({ customer_id: 1, amount: 1 })
    .toArray()
  const insertedTyped = await contract.contractOrders
    .find({ id: { $in: [firstContractId, ...batchIds] } }, { sort: { customerId: 1, amount: 1 } })
    .toArray()
  const insertedExpected = insertedNative.map(({ _id, customer_id, status, amount }) => ({
    id: _id,
    customerId: customer_id,
    status,
    amount,
  }))
  if (
    JSON.stringify(insertedTyped) !== JSON.stringify(insertedExpected) ||
    (await contract.contractOrders.findOne({ id: firstContractId }))?.customerId !== "c1" ||
    (await contract.contractOrders.countDocuments({ status: "paid" })) !==
      (await contractNative.countDocuments({ status: "paid" })) ||
    JSON.stringify((await contract.contractOrders.distinct("customerId", {})).sort()) !==
      JSON.stringify((await contractNative.distinct("customer_id", {})).sort())
  )
    throw new Error("installed read and insert operations differed from native MongoDB results")

  const secondBatchId = batchIds[1]
  if (!secondBatchId) throw new Error("the installed batch insert did not return its second ID")
  const oneUpdate = await contract.contractOrders.updateOne(
    { id: secondBatchId },
    { $set: { status: "paid" } },
  )
  const manyUpdate = await contract.contractOrders.updateMany(
    { customerId: "c1", status: "paid" },
    { $inc: { amount: 1 } },
  )
  if (
    oneUpdate.matchedCount !== 1 ||
    oneUpdate.modifiedCount !== 1 ||
    manyUpdate.matchedCount !== 2 ||
    manyUpdate.modifiedCount !== 2
  )
    throw new Error("installed update operations returned unexpected counts")
  const afterUpdates = await contract.contractOrders
    .find({}, { sort: { customerId: 1, amount: 1 } })
    .toArray()
  const afterUpdatesNative = await contractNative
    .find({})
    .sort({ customer_id: 1, amount: 1 })
    .toArray()
  const afterUpdatesExpected = afterUpdatesNative.map(({ _id, customer_id, status, amount }) => ({
    id: _id,
    customerId: customer_id,
    status,
    amount,
  }))
  if (JSON.stringify(afterUpdates) !== JSON.stringify(afterUpdatesExpected))
    throw new Error("installed update operations did not match native stored documents")

  const oneDelete = await contract.contractOrders.deleteOne({ id: firstContractId })
  const manyDelete = await contract.contractOrders.deleteMany({ customerId: "c2" })
  if (oneDelete !== 1 || manyDelete !== 1)
    throw new Error("installed delete operations returned unexpected counts")
  const remainingTyped = await contract.contractOrders.find({}).toArray()
  const remainingNative = await contractNative.find({}).toArray()
  if (
    remainingTyped.length !== 1 ||
    remainingTyped[0]?.customerId !== "c1" ||
    remainingTyped[0]?.amount !== 16 ||
    remainingNative.length !== 1 ||
    remainingNative[0]?.customer_id !== "c1" ||
    remainingNative[0]?.amount !== 16
  )
    throw new Error("installed delete operations did not leave the native expected document")

  await contractNative.insertMany([
    { _id: new ObjectId(), customer_id: "c1", status: "paid", amount: 65 },
    { _id: new ObjectId(), customer_id: "c1", status: "paid", amount: 45 },
    { _id: new ObjectId(), customer_id: "c2", status: "paid", amount: 65 },
  ])
  const composed = await contract.contractOrders
    .aggregate()
    .match({ status: "paid" })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
    .facet({
      leaders: (branch) =>
        branch
          .sort({ total: -1 })
          .lookup({
            from: "contractCustomers",
            localField: "_id",
            foreignField: "code",
            as: "matches",
          })
          .unwind("$matches"),
      summary: (branch) =>
        branch.group({ _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } }),
    })
    .toArray()
  const nativeComposed: {
    leaders: {
      _id: string
      total: number
      matches: { _id: ObjectId; customer_code: string; display_name: string }
    }[]
    summary: { _id: null; customers: number; revenue: number }[]
  }[] = await contractNative
    .aggregate<{
      leaders: {
        _id: string
        total: number
        matches: { _id: ObjectId; customer_code: string; display_name: string }
      }[]
      summary: { _id: null; customers: number; revenue: number }[]
    }>([
      { $match: { status: "paid" } },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
      {
        $facet: {
          leaders: [
            { $sort: { total: -1 } },
            {
              $lookup: {
                from: "installed-contract-customers",
                localField: "_id",
                foreignField: "customer_code",
                as: "matches",
              },
            },
            { $unwind: "$matches" },
          ],
          summary: [
            { $group: { _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } } },
          ],
        },
      },
    ])
    .toArray()
  const nativeComposedExpected = nativeComposed.map(({ leaders, summary }) => ({
    leaders: leaders.map(({ _id, total, matches }) => ({
      _id,
      total,
      matches: {
        id: matches._id,
        code: matches.customer_code,
        label: matches.display_name,
      },
    })),
    summary,
  }))
  if (JSON.stringify(composed) !== JSON.stringify(nativeComposedExpected))
    throw new Error("installed composed report differed from the independent native pipeline")
} finally {
  await client.db(databaseName).dropDatabase()
  await client.close()
}
