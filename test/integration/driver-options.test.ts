import { it, expect } from "vitest"
import { api, orders } from "../helpers/installed.ts"
import { useDatabase } from "../helpers/database.ts"

const { client, first, commands } = useDatabase()

it("forwards mapped driver options on supported commands", async () => {
  const native = first.collection("orders")
  await native.createIndex({ customer_id: 1 }, { name: "orders_by_customer" })
  commands.length = 0
  await native.insertOne({ _id: new api.ObjectId(), customer_id: "c1", amount: 10 })
  const bound = api.mongoshape(first, { schema: { shopOrders: orders } }).shopOrders

  await bound
    .find(
      {},
      {
        hint: { customerId: 1 },
        maxTimeMS: 5000,
        batchSize: 1,
        sort: { amount: 1 },
        allowDiskUse: true,
      },
    )
    .toArray()
  const find = commands.find((event) => event.commandName === "find")!.command
  expect(find.hint).toStrictEqual({ customer_id: 1 })
  expect(find).toMatchObject({ maxTimeMS: 5000, batchSize: 1, allowDiskUse: true })

  commands.length = 0
  await bound.findOne(
    { customerId: "c1" },
    {
      hint: "orders_by_customer",
      maxTimeMS: 5000,
      collation: { locale: "simple" },
      allowDiskUse: true,
      sort: { amount: 1 },
    },
  )
  const findOne = commands.find((event) => event.commandName === "find")!.command
  expect(findOne).toMatchObject({
    hint: "orders_by_customer",
    maxTimeMS: 5000,
    collation: { locale: "simple" },
    allowDiskUse: true,
  })

  commands.length = 0
  await bound.insertOne({ customerId: "c2", amount: 12 }, { maxTimeMS: 5000 })
  const insert = commands.find((event) => event.commandName === "insert")!.command
  expect(insert.maxTimeMS).toBe(5000)

  commands.length = 0
  await bound.insertMany([{ customerId: "c3", amount: 13 }], { maxTimeMS: 5000 })
  expect(commands.find((event) => event.commandName === "insert")!.command.maxTimeMS).toBe(5000)

  commands.length = 0
  await bound
    .aggregate({ hint: "orders_by_customer", maxTimeMS: 5000, batchSize: 0, allowDiskUse: true })
    .match({ customerId: "c1" })
    .toArray()
  const aggregate = commands.find((event) => event.commandName === "aggregate")!.command
  expect(aggregate.hint).toBe("orders_by_customer")
  expect(aggregate).toMatchObject({ maxTimeMS: 5000, allowDiskUse: true, cursor: { batchSize: 0 } })

  commands.length = 0
  await bound.countDocuments(
    { customerId: "c1" },
    {
      hint: { customerId: 1 },
      maxTimeMS: 5000,
      allowDiskUse: true,
    },
  )
  const count = commands.find((event) => event.commandName === "aggregate")!.command
  expect(count.hint).toMatchObject({ customer_id: 1 })
  expect(count).toMatchObject({ maxTimeMS: 5000, allowDiskUse: true })

  commands.length = 0
  await bound.distinct("customerId", {}, { hint: "orders_by_customer", maxTimeMS: 5000 })
  const distinct = commands.find((event) => event.commandName === "distinct")!.command
  expect(distinct.hint).toBe("orders_by_customer")
  expect(distinct.maxTimeMS).toBe(5000)

  commands.length = 0
  await bound.updateOne(
    { customerId: "c1" },
    { $inc: { amount: 1 } },
    { hint: { customerId: 1 }, maxTimeMS: 5000 },
  )
  const update = commands.find((event) => event.commandName === "update")!.command
  expect(update).toMatchObject({ maxTimeMS: 5000 })
  expect(update.updates[0]).toMatchObject({ hint: { customer_id: 1 } })

  commands.length = 0
  await bound.deleteOne({ customerId: "c1" }, { hint: "orders_by_customer", maxTimeMS: 5000 })
  const deletion = commands.find((event) => event.commandName === "delete")!.command
  expect(deletion).toMatchObject({ maxTimeMS: 5000 })
  expect(deletion.deletes[0]).toMatchObject({ hint: "orders_by_customer" })
})

it("keeps lazy find and aggregate options across repeated multi-batch executions", async () => {
  const native = first.collection("driver_option_lazy_batches")
  await native.createIndex({ customer_id: 1 }, { name: "customer_source" })
  await native.insertMany(
    Array.from({ length: 7 }, (_, index) => ({
      _id: new api.ObjectId(),
      customer_id: `c${index}`,
    })),
  )
  const lazyOrders = api.collection("driver_option_lazy_batches", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
  })
  const bound = api.mongoshape(first, { schema: { shopOrders: lazyOrders } }).shopOrders
  const session = client.startSession()
  const hint: { customerId: 1 | -1 } = { customerId: 1 }
  const findOptions = { session, hint, batchSize: 2, maxTimeMS: 5000 }
  const aggregateOptions = { session, hint, batchSize: 2, maxTimeMS: 5000 }
  const findQuery = bound.find({}, findOptions)
  const aggregateQuery = bound.aggregate(aggregateOptions).group({ _id: "$customerId" })
  hint.customerId = -1
  findOptions.maxTimeMS = 6000
  aggregateOptions.maxTimeMS = 6000
  try {
    expect(await findQuery.toArray()).toHaveLength(7)
    expect(await findQuery.toArray()).toHaveLength(7)
    expect(await aggregateQuery.toArray()).toHaveLength(7)
    expect(await aggregateQuery.toArray()).toHaveLength(7)
    const findCommands = commands.filter((event) => event.commandName === "find")
    const aggregateCommands = commands.filter((event) => event.commandName === "aggregate")
    expect(findCommands).toHaveLength(2)
    expect(aggregateCommands).toHaveLength(2)
    for (const event of findCommands) {
      expect(event.command).toMatchObject({
        hint: { customer_id: 1 },
        batchSize: 2,
        maxTimeMS: 5000,
      })
      expect(event.command.lsid).toStrictEqual(session.id)
    }
    for (const event of aggregateCommands) {
      expect(event.command).toMatchObject({
        hint: { customer_id: 1 },
        cursor: { batchSize: 2 },
        maxTimeMS: 5000,
      })
      expect(event.command.pipeline).toContainEqual({ $group: { _id: "$customer_id" } })
      expect(event.command.lsid).toStrictEqual(session.id)
    }
    const getMoreCommands = commands.filter((event) => event.commandName === "getMore")
    expect(getMoreCommands.length).toBeGreaterThan(0)
    expect(getMoreCommands.every((event) => event.command.batchSize === 2)).toBe(true)
  } finally {
    await session.endSession()
  }
})
