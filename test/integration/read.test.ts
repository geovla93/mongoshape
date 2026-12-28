import { it, expect, beforeEach, vi } from "vitest"
import { api, orders } from "../helpers/installed.ts"
import { useOrders, bind, validationError, spyOnFindOne } from "../helpers/database.ts"

let findOne: ReturnType<typeof spyOnFindOne>
beforeEach(() => {
  findOne = spyOnFindOne()
})
const { client, first, second, id, commands } = useOrders()

it("reads an alternate root ID alongside an application field named _id", async () => {
  const definition = api.collection("alternate_read_ids", {
    orderId: api.objectId("_id"),
    _id: api.string("legacy_id"),
    status: api.oneOf(["open", "paid"]),
  })
  const native = first.collection("alternate_read_ids")
  const bound = api.mongoshape(first, { schema: { alternateOrders: definition } }).alternateOrders
  const ids = [new api.ObjectId(), new api.ObjectId()] as const
  await native.insertMany([
    { _id: ids[0], legacy_id: "old-1", status: "open" },
    { _id: ids[1], legacy_id: "old-2", status: "paid" },
  ])

  const projected = await bound.find({}, { projection: { _id: 1 }, sort: { _id: 1 } }).toArray()
  expect(projected).toStrictEqual([
    { orderId: ids[0], _id: "old-1" },
    { orderId: ids[1], _id: "old-2" },
  ])
  expect(await bound.findOne({ _id: "old-2" })).toStrictEqual({
    orderId: ids[1],
    _id: "old-2",
    status: "paid",
  })
  expect(await bound.countDocuments({ status: "open" })).toBe(1)
  expect((await bound.distinct("_id", {})).toSorted()).toStrictEqual(["old-1", "old-2"])
  const findCommand = commands.find(
    (event) => event.commandName === "find" && event.command.find === "alternate_read_ids",
  )!.command
  expect(findCommand.projection).toStrictEqual({ legacy_id: 1 })
  expect([...findCommand.sort]).toStrictEqual([["legacy_id", 1]])
})

it("sorts projected reads by mapped fields without adding a tie breaker", async () => {
  const definition = api.collection("sorted_projected_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const native = first.collection("sorted_projected_orders")
  const ids = [
    new api.ObjectId("000000000000000000000002"),
    new api.ObjectId("000000000000000000000001"),
    new api.ObjectId("000000000000000000000000"),
  ] as const
  await native.insertMany([
    { _id: ids[0], customer_id: "first", amount: 45 },
    { _id: ids[1], customer_id: "second", amount: 45 },
    { _id: ids[2], customer_id: "lower", amount: 30 },
  ])

  const page = await bound
    .find({}, { projection: { id: 0, customerId: 1 }, sort: { amount: -1, id: 1 } })
    .toArray()
  expect(page).toHaveLength(3)
  expect(page.map((row) => row.customerId)).toEqual(["second", "first", "lower"])
  const findCommand = commands.find(
    (event) => event.commandName === "find" && event.command.find === "sorted_projected_orders",
  )!.command
  expect([...findCommand.sort]).toEqual([
    ["amount", -1],
    ["_id", 1],
  ])
  expect(findCommand.projection).toStrictEqual({ _id: 0, customer_id: 1 })

  const firstSorted = await bound.findOne(
    {},
    { projection: { id: 0, customerId: 1 }, sort: { amount: 1 } },
  )
  expect(firstSorted).toStrictEqual({ customerId: "lower" })
  const findOneSort = commands
    .filter(
      (event) =>
        event.commandName === "find" &&
        event.command.find === "sorted_projected_orders" &&
        event.command.sort,
    )
    .at(-1)!.command.sort
  expect([...findOneSort]).toEqual([["amount", 1]])
})

it("binds only schema keys and rejects invalid bindings without database work", () => {
  const { mongoshape } = api
  expect(Object.keys(mongoshape(first, { schema: { shopOrders: orders } }))).toEqual(["shopOrders"])
  // @ts-expect-error invalid database schema
  expect(() => mongoshape(first, { schema: { a: orders, b: orders } })).toThrow()
  // @ts-expect-error invalid database schema
  expect(() => mongoshape(first, { schema: { bad: {} } })).toThrow()
  // @ts-expect-error invalid database schema
  expect(() => mongoshape(first, { schema: { bad: { ...orders } } })).toThrow()
  expect(findOne).not.toHaveBeenCalled()
  expect(commands).toHaveLength(0)
})

it("maps id to _id and forwards the same session to the orders command", async () => {
  const session = client.startSession()
  try {
    const match = await bind(first).findOne({ id }, { session })
    expect(match).toStrictEqual({ id, customerId: "c1", amount: 65 })
    expect(findOne).toHaveBeenCalledTimes(1)
    const [filter, options] = findOne.mock.calls[0]!
    expect(filter).toEqual({ _id: id })
    expect(options!.session).toBe(session)
    const { command } = commands.find((event) => event.commandName === "find")!
    expect(command.$db).toBe(first.databaseName)
    expect(command.find).toBe("orders")
    expect(command.filter).toEqual({ _id: id })
    expect(command.lsid).toEqual(session.id)
  } finally {
    await session.endSession()
  }
})

it("uses standard BSON promotion regardless of the client useBigInt64 setting", async () => {
  const definition = api.collection("lazy_find_bson", {
    id: api.objectId("_id"),
    amount: api.number(),
  })
  const native = first.collection("lazy_find_bson")
  const decodeId = new api.ObjectId()
  await native.insertOne({ _id: decodeId, amount: api.Long.fromString("45") })
  const bigintNativeDb = client.db(first.databaseName, { useBigInt64: true })
  const bigintDb = api.mongoshape(bigintNativeDb, {
    schema: { lazyFindBson: definition },
  }).lazyFindBson
  expect((await bigintDb.find({ id: decodeId }).toArray())[0]?.amount).toBe(45)
  expect((await bigintDb.findOne({ id: decodeId }))?.amount).toBe(45)
  expect(
    (await bigintNativeDb.collection("lazy_find_bson").findOne({ _id: decodeId }))!.amount,
  ).toBe(45n)
})

it("rejects an explicit undefined find filter before driver work", () => {
  const definition = api.collection("undefined_find_filter", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
  })
  const bound = api.mongoshape(first, {
    schema: { undefinedFindFilter: definition },
  }).undefinedFindFilter
  const find = vi.spyOn(api.Collection.prototype, "find")
  // @ts-expect-error invalid read arguments
  expect(() => bound.find(undefined)).toThrow(api.MongoShapeValidationError)
  // @ts-expect-error invalid read arguments
  expect(() => bound.find(undefined, {})).toThrow(api.MongoShapeValidationError)
  // @ts-expect-error invalid read arguments
  expect(() => bound.find({}, { session: {} })).toThrow(api.MongoShapeValidationError)
  // @ts-expect-error invalid read arguments
  expect(() => bound.find({}, { limit: 0 })).toThrow(api.MongoShapeValidationError)
  expect(find).not.toHaveBeenCalled()
})

it("isolates database bindings and returns null for a missing order", async () => {
  const a = bind(first)
  const b = bind(second)
  expect(await a.findOne({ id: new api.ObjectId() })).toBeNull()
  expect(await a.findOne({ id })).toStrictEqual({ id, customerId: "c1", amount: 65 })
  const other = { id, customerId: "other-db", amount: 90 }
  expect(await b.findOne({ id })).toStrictEqual(other)
  expect(await b.findOne({})).toStrictEqual(other)
  expect(await first.collection("orders").findOne({ _id: id })).toStrictEqual({
    _id: id,
    customer_id: "c1",
    amount: 65,
    unmodeled: "keep me",
  })
})

it("supports an unmapped _id and an own field named __proto__", async () => {
  const special = api.collection("special", {
    _id: api.objectId(),
    ["__proto__"]: api.string("proto_value"),
  })
  await first.collection("special").insertOne({ _id: id, proto_value: "safe" })
  const db = api.mongoshape(first, { schema: { special } })
  const row = await db.special.findOne({ _id: id })
  expect(row).toStrictEqual({ _id: id, ["__proto__"]: "safe" })
  expect(Object.hasOwn(row!, "__proto__")).toBe(true)
})

it.each([
  ["missing filter", [], "filter", "undefined"],
  ["null ID", [{ id: null }], "id", "null"],
  ["unknown operator", [{ $where: "this.amount > 0" }], "$where", "string"],
  ["inherited key", [{ constructor: true }], "constructor", "boolean"],
  ["unsupported option", [{}, { projection: 7 }], "projection", "number"],
  ["invalid session", [{}, { session: {} }], "session", "object"],
  ["explicit undefined", [{}, { session: undefined }], "session", "undefined"],
  ["extra argument", [{}, {}, "extra"], "arguments", "string"],
])("rejects %s before calling the driver", async (_, args, path, actual) => {
  // @ts-expect-error invalid read arguments
  const error = await validationError(bind(first).findOne(...args))
  expect(error).toMatchObject({ operation: "findOne", phase: "input", path, actual })
  expect(findOne).not.toHaveBeenCalled()
})

it("propagates the original driver error", async () => {
  const error = new Error("driver failure")
  findOne.mockRejectedValueOnce(error)
  await expect(bind(first).findOne({ id })).rejects.toBe(error)
})
