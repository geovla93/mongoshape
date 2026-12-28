import type { CommandStartedEvent, Document } from "mongodb"
import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { client, first, commands } = useDatabase()

it.each([
  ["deleteOne", 1, 1],
  ["deleteMany", 2, 0],
] as const)(
  "%s deletes the mapped customer matches and preserves other customers",
  async (operation, expectedDeleted, limit) => {
    const definition = api.collection(`mapped_${operation}_orders`, {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const native = first.collection(`mapped_${operation}_orders`)
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
    await native.insertMany([
      { _id: ids[0], customer_id: "c1", status: "open" },
      { _id: ids[1], customer_id: "c1", status: "open" },
      { _id: ids[2], customer_id: "c2", status: "open" },
    ])
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const session = client.startSession()
    const deleteSpy = vi.spyOn(api.Collection.prototype, operation)
    const remove = (customerId: string) =>
      operation === "deleteOne"
        ? bound.deleteOne({ customerId }, { session })
        : bound.deleteMany({ customerId }, { session })
    try {
      commands.length = 0
      const customerOrders = await native.find({ customer_id: "c1" }).toArray()
      expect(customerOrders).toHaveLength(2)
      expect(await remove("c1")).toBe(expectedDeleted)
      expect(deleteSpy.mock.calls.at(-1)?.[1]?.session).toBe(session)
      expect(deleteSpy.mock.calls.at(-1)?.[0]).toStrictEqual({ customer_id: "c1" })
      const deleteCommand = commands.find((event) => event.commandName === "delete")
      expect(deleteCommand?.command.deletes).toEqual([{ q: { customer_id: "c1" }, limit }])
      const remainingCustomerOrders = await native.find({ customer_id: "c1" }).toArray()
      expect(remainingCustomerOrders).toHaveLength(2 - expectedDeleted)
      expect(
        remainingCustomerOrders.every((row) => [ids[0], ids[1]].some((id) => id.equals(row._id))),
      ).toBe(true)
      expect(await remove("missing")).toBe(0)
      expect(await native.find({ customer_id: "c2" }).toArray()).toMatchObject([
        { _id: ids[2], customer_id: "c2" },
      ])
    } finally {
      await session.endSession()
    }
  },
)

it.each([
  ["literal", () => ({})],
  [
    "dynamically emptied",
    () => {
      const filter: { customerId?: string } = { customerId: "c1" }
      delete filter.customerId
      return filter
    },
  ],
] as const)(
  "rejects a %s empty deleteOne filter before the driver call",
  async (_name, makeFilter) => {
    const definition = api.collection("empty_single_delete_filter", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const deleteOneSpy = vi.spyOn(api.Collection.prototype, "deleteOne")
    // @ts-expect-error invalid delete arguments
    const error = await validationError(bound.deleteOne(makeFilter()))
    expect(error).toMatchObject({
      operation: "deleteOne",
      phase: "input",
      path: "filter",
      reason: "emptyFilter",
    })
    expect(deleteOneSpy).not.toHaveBeenCalled()
  },
)

it.each([
  ["literal", () => ({})],
  [
    "dynamically emptied",
    () => {
      const filter: { status?: string } = { status: "open" }
      delete filter.status
      return filter
    },
  ],
] as const)(
  "allows a %s deleteMany filter to delete all three matches",
  async (_name, makeFilter) => {
    const definition = api.collection("empty_multi_delete_filter", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const native = first.collection("empty_multi_delete_filter")
    await native.insertMany(
      ["open", "open", "open"].map((status) => ({ _id: new api.ObjectId(), status })),
    )
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

    expect(await bound.deleteMany(makeFilter())).toBe(3)
    expect(await native.countDocuments({})).toBe(0)
  },
)

it.each(["deleteOne", "deleteMany"] as const)(
  "rejects unsupported %s options before a driver call",
  async (operation) => {
    const definition = api.collection(`unsupported_${operation}_options`, {
      id: api.objectId("_id"),
      status: api.string(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const deleteSpy = vi.spyOn(api.Collection.prototype, operation)
    // @ts-expect-error invalid delete arguments
    await expect(bound[operation]({ status: "open" }, { limit: 1 })).rejects.toMatchObject({
      operation,
      phase: "input",
      path: "limit",
      reason: "unsupportedOption",
    })
    expect(deleteSpy).not.toHaveBeenCalled()
  },
)

it.each([
  ["deleteOne", "missing"],
  ["deleteMany", "missing"],
  ["deleteOne", "hidden"],
  ["deleteMany", "hidden"],
] as const)(
  "rejects %s with a %s filter without calling either driver method",
  async (operation, kind) => {
    const definition = api.collection(`invalid_${operation}_${kind}_filter`, {
      id: api.objectId("_id"),
      status: api.string(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const deleteOneSpy = vi.spyOn(api.Collection.prototype, "deleteOne")
    const deleteManySpy = vi.spyOn(api.Collection.prototype, "deleteMany")
    const call =
      // @ts-expect-error invalid delete arguments
      kind === "missing" ? bound[operation]() : bound[operation]({ status: "open", hidden: true })
    const error = await validationError(call)
    expect(error).toMatchObject(
      kind === "missing"
        ? { operation, phase: "input", path: "filter", reason: "invalidFilter" }
        : { operation, phase: "input", path: "hidden" },
    )
    expect(deleteOneSpy).not.toHaveBeenCalled()
    expect(deleteManySpy).not.toHaveBeenCalled()
  },
)

it.each(["deleteOne", "deleteMany"] as const)(
  "preserves %s driver error identity",
  async (operation) => {
    const definition = api.collection(`driver_error_${operation}`, {
      id: api.objectId("_id"),
      status: api.string(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const deleteSpy = vi.spyOn(api.Collection.prototype, operation)
    const driverError = new api.MongoServerError({ message: "controlled delete failure", code: 91 })
    deleteSpy.mockRejectedValueOnce(driverError)
    await expect(bound[operation]({ status: "open" })).rejects.toBe(driverError)
  },
)

it.each(["deleteOne", "deleteMany"] as const)(
  "rejects an unacknowledged %s result without its count",
  async (operation) => {
    const definition = api.collection(`unacknowledged_${operation}_result`, {
      id: api.objectId("_id"),
      status: api.string(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const deleteSpy = vi.spyOn(api.Collection.prototype, operation)
    deleteSpy.mockImplementationOnce(async () => ({ acknowledged: false, deletedCount: 99 }))
    const error = await validationError(bound[operation]({ status: "open" }))
    expect(error).toMatchObject({
      operation,
      phase: "result",
      reason: "unacknowledged",
    })
    expect(error).not.toHaveProperty("deletedCount")
  },
)

it("rejects inherited unacknowledged delete concern before driver calls", async () => {
  const unacknowledgedClient = new api.MongoClient(process.env.MONGODB_URI!, {
    writeConcern: { w: 0 },
    monitorCommands: true,
  })
  await unacknowledgedClient.connect()
  try {
    const definition = api.collection("unacknowledged_deletes", {
      id: api.objectId("_id"),
      status: api.string(),
    })
    const bound = api.mongoshape(unacknowledgedClient.db(first.databaseName), {
      schema: { orders: definition },
    }).orders
    const deleteOneSpy = vi.spyOn(api.Collection.prototype, "deleteOne")
    const deleteManySpy = vi.spyOn(api.Collection.prototype, "deleteMany")
    await expect(bound.deleteOne({ status: "open" })).rejects.toMatchObject({
      operation: "deleteOne",
      path: "writeConcern",
      reason: "unacknowledgedWrite",
    })
    await expect(bound.deleteMany({})).rejects.toMatchObject({
      operation: "deleteMany",
      path: "writeConcern",
      reason: "unacknowledgedWrite",
    })
    expect(deleteOneSpy).not.toHaveBeenCalled()
    expect(deleteManySpy).not.toHaveBeenCalled()

    const acknowledgedDatabase = unacknowledgedClient.db(first.databaseName, {
      writeConcern: { w: 1 },
    })
    const acknowledgedId = new api.ObjectId()
    await acknowledgedDatabase.collection("unacknowledged_deletes").insertOne({
      _id: acknowledgedId,
      status: "open",
    })
    const acknowledgedBound = api.mongoshape(acknowledgedDatabase, {
      schema: { orders: definition },
    }).orders
    const deleteCommands: Document[] = []
    const commandListener = (event: CommandStartedEvent) => {
      if (event.commandName === "delete" && event.command.delete === "unacknowledged_deletes")
        deleteCommands.push(event.command)
    }
    unacknowledgedClient.on("commandStarted", commandListener)
    expect(await acknowledgedBound.deleteOne({ id: acknowledgedId })).toBe(1)
    expect(deleteCommands.at(-1)?.writeConcern).toEqual({ w: 1 })
    unacknowledgedClient.off("commandStarted", commandListener)
  } finally {
    await unacknowledgedClient.close()
  }
})
