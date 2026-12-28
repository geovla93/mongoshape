import { it, describe, expect, beforeEach, afterEach } from "vitest"
import type { Db, MongoClient, ObjectId, Collection, CommandStartedEvent } from "mongodb"
import { api, shopApp, shopDatabaseName } from "../helpers/installed.ts"

const createShopBindings = (database: Db) => {
  const address = api.object("shipping_address", {
    postalCode: api.string("postal_code"),
  })
  const fields = {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.oneOf(["open", "paid"]).default("open"),
    amount: api.number(),
  }
  const optional = api.collection("orders", {
    ...fields,
    shipping: address.nullable().optional().default(null),
  })
  const required = api.collection("orders", {
    ...fields,
    shipping: address.nullable(),
  })
  return {
    optional: api.mongoshape(database, { schema: { orders: optional } }).orders,
    required: api.mongoshape(database, { schema: { orders: required } }).orders,
  }
}

describe("existing shop adoption", () => {
  let shopClient: MongoClient
  let database: Db
  let native: Collection
  let orderFindCommands: CommandStartedEvent[]
  let ids: ObjectId[]
  let optionalOrders: ReturnType<typeof createShopBindings>["optional"]
  let requiredOrders: ReturnType<typeof createShopBindings>["required"]
  let createdIds: ObjectId[]
  beforeEach(async () => {
    createdIds = []
    shopClient = new api.MongoClient(process.env.MONGODB_URI!, { monitorCommands: true })
    await shopClient.connect()
    database = shopClient.db(shopDatabaseName)
    native = database.collection("orders")
    orderFindCommands = []
    shopClient.on("commandStarted", (event) => {
      if (event.commandName === "find" && event.command.find === "orders")
        orderFindCommands.push(event)
    })
    ids = ["11", "12", "13", "14"].map((id) => new api.ObjectId(`0000000000000000000000${id}`))
    ;({ optional: optionalOrders, required: requiredOrders } = createShopBindings(database))
  }, 120_000)

  afterEach(async () => {
    if (!shopClient) return
    try {
      if (native && ids) {
        if (createdIds.length > 0) await native.deleteMany({ _id: { $in: createdIds } })
        await native.updateOne({ _id: ids[3]! }, { $set: { status: "open" } })
        await database.collection("numeric_orders").deleteMany({})
      }
    } finally {
      await shopClient.close()
    }
  })

  it("maps customer and shipping fields while keeping missing shipping optional", async () => {
    expect(shopApp.driverAfter.packagePath).toBe(shopApp.driverBefore.packagePath)
    expect(shopApp.driverAfter.version).toBe(shopApp.driverBefore.version)
    expect(shopApp.appDriverPath).toBe(shopApp.packageDriverPath)
    expect(shopApp.installedPackage.dependencies.mongodb).toBe(shopApp.driverAfter.version)

    expect(await optionalOrders.findOne({ id: ids[0]! })).not.toHaveProperty("shipping")
    await expect(requiredOrders.findOne({ id: ids[0]! })).rejects.toMatchObject({
      phase: "result",
      path: "shipping",
    })
    for (const bound of [optionalOrders, requiredOrders]) {
      expect(await bound.findOne({ id: ids[1]! })).toMatchObject({
        customerId: "c3",
        shipping: { postalCode: "10558" },
      })
      expect(await bound.findOne({ id: ids[2]! })).toHaveProperty("shipping", null)
      await expect(bound.findOne({ id: ids[3]! })).rejects.toMatchObject({
        phase: "result",
        path: "amount",
        expected: "number",
        actual: "string",
      })

      const customers = await bound
        .find({}, { projection: { id: 0, customerId: 1 }, sort: { id: 1 } })
        .toArray()
      expect(customers).toStrictEqual([
        { customerId: "c2" },
        { customerId: "c3" },
        { customerId: "c1" },
        { customerId: "c1" },
      ])
      const distinctCustomers = await bound.distinct("customerId", {})
      expect(distinctCustomers).toHaveLength(3)
      expect([...distinctCustomers].sort()).toStrictEqual(["c1", "c2", "c3"])
      expect(await bound.distinct("shipping.postalCode", {})).toEqual(["10558"])
      const postalRows = await bound
        .find({}, { projection: { id: 0, "shipping.postalCode": 1 }, sort: { id: 1 } })
        .toArray()
      expect(postalRows).toStrictEqual([{}, { shipping: { postalCode: "10558" } }, {}, {}])
      expect(Object.hasOwn(postalRows[0]!, "shipping")).toBe(false)
      expect(Object.hasOwn(postalRows[2]!, "shipping")).toBe(false)
      expect(Object.hasOwn(postalRows[3]!, "shipping")).toBe(false)
    }

    const mapped = await optionalOrders.findOne(
      { customerId: "c3" },
      { projection: { id: 0, customerId: 1, "shipping.postalCode": 1 } },
    )
    const direct = await native.findOne(
      { customer_id: "c3" },
      { projection: { _id: 0, customer_id: 1, "shipping_address.postal_code": 1 } },
    )
    expect(mapped).toStrictEqual({
      customerId: direct!.customer_id,
      shipping: { postalCode: direct!.shipping_address.postal_code },
    })

    createdIds.push(await optionalOrders.insertOne({ customerId: "c4", amount: 5 }))
    createdIds.push(await requiredOrders.insertOne({ customerId: "c5", amount: 6 }))
    const newOptionalId = createdIds[0]!
    const newRequiredId = createdIds[1]!
    expect(await native.findOne({ _id: newOptionalId })).toHaveProperty("shipping_address", null)
    expect(await native.findOne({ _id: newRequiredId })).toHaveProperty("shipping_address", null)
  })

  it("updates a confirmed payment without reading or repairing its malformed amount", async () => {
    orderFindCommands.length = 0
    const update = await optionalOrders.updateOne({ id: ids[3]! }, { $set: { status: "paid" } })
    expect(orderFindCommands).toHaveLength(0)
    expect(update).toMatchObject({ matchedCount: 1, modifiedCount: 1 })
    expect(await native.findOne({ _id: ids[3]! })).toHaveProperty("amount", "45")
    expect(
      await optionalOrders.findOne({ id: ids[3]! }, { projection: { id: 0, customerId: 1 } }),
    ).toStrictEqual({ customerId: "c1" })

    orderFindCommands.length = 0
    await expect(optionalOrders.findOne({ id: ids[3]! })).rejects.toMatchObject({
      phase: "result",
      path: "amount",
      expected: "number",
      actual: "string",
    })
    expect(orderFindCommands).toHaveLength(1)
    orderFindCommands.length = 0
    await expect(
      optionalOrders.findOne({ id: ids[3]! }, { projection: { id: 0, amount: 1 } }),
    ).rejects.toMatchObject({ path: "amount", expected: "number", actual: "string" })
    expect(orderFindCommands).toHaveLength(1)
  })

  it("compares typed and direct reports when aggregation skips a malformed amount", async () => {
    await optionalOrders.updateOne({ id: ids[3]! }, { $set: { status: "paid" } })
    const typed = await optionalOrders
      .aggregate()
      .match({ customerId: "c1", status: "paid" })
      .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
      .toArray()
    const directReport = await native
      .aggregate([
        { $match: { customer_id: "c1", status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" }, count: { $count: {} } } },
      ])
      .toArray()
    expect(typed).toStrictEqual([{ _id: "c1", total: 65, count: 2 }])
    expect(directReport).toStrictEqual([{ _id: "c1", total: 65, count: 2 }])
    expect(
      await optionalOrders
        .aggregate()
        .match({ customerId: "c1", status: "paid" })
        .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
        .match({ total: { $gte: 100 } })
        .toArray(),
    ).toEqual([])
    expect(
      await native
        .aggregate([
          { $match: { customer_id: "c1", status: "paid" } },
          { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
          { $match: { total: { $gte: 100 } } },
        ])
        .toArray(),
    ).toStrictEqual([])

    const numericNative = database.collection("numeric_orders")
    await numericNative.insertMany([
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        status: "paid",
        amount: 65,
        shipping_address: { postal_code: "10558" },
      },
      { _id: new api.ObjectId(), customer_id: "c1", status: "paid", amount: 45 },
    ])
    const numericDefinition = api.collection("numeric_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number(),
    })
    const numericOrders = api.mongoshape(database, {
      schema: { orders: numericDefinition },
    }).orders
    const numericTyped = await numericOrders
      .aggregate()
      .match({ customerId: "c1", status: "paid" })
      .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
      .match({ total: { $gte: 100 } })
      .toArray()
    expect(numericTyped).toEqual([{ _id: "c1", total: 110, count: 2 }])
    const numericDirect = await numericNative
      .aggregate([
        { $match: { customer_id: "c1", status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" }, count: { $count: {} } } },
        { $match: { total: { $gte: 100 } } },
      ])
      .toArray()
    expect(numericDirect).toStrictEqual([{ _id: "c1", total: 110, count: 2 }])
  })
})
