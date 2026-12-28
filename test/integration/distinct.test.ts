import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { client, first, commands } = useDatabase()

it("counts full matches and returns validated distinct mapped scalar values", async () => {
  const definition = api.collection("count_distinct_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    shipping: api
      .object("shipping_address", {
        postalCode: api.string("postal_code"),
        nullablePostalCode: api.string("postal_code_nullable").nullable().optional(),
      })
      .nullable()
      .optional(),
  })
  const native = first.collection("count_distinct_orders")
  const bound = api.mongoshape(first, { schema: { shopOrders: definition } }).shopOrders
  await native.insertMany([
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      shipping_address: { postal_code: "10558", postal_code_nullable: "10558" },
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      shipping_address: { postal_code: "10558", postal_code_nullable: null },
    },
    { _id: new api.ObjectId(), customer_id: "c2", shipping_address: {} },
    { _id: new api.ObjectId(), customer_id: "c2" },
    { _id: new api.ObjectId(), customer_id: "c3", shipping_address: null },
  ])

  const session = client.startSession()
  const countDocuments = vi.spyOn(api.Collection.prototype, "countDocuments")
  const distinct = vi.spyOn(api.Collection.prototype, "distinct")
  try {
    expect(await bound.countDocuments({ "shipping.postalCode": "10558" })).toBe(2)
    expect(await bound.countDocuments({ customerId: "none" })).toBe(0)
    expect(await bound.countDocuments({ customerId: "c1" }, { session })).toBe(
      await native.countDocuments({ customer_id: "c1" }),
    )
    expect((await bound.distinct("customerId", {}, { session })).toSorted()).toEqual([
      "c1",
      "c2",
      "c3",
    ])
    const typedPostalCodes = await bound.distinct("shipping.nullablePostalCode", {})
    const directPostalCodes = await native.distinct("shipping_address.postal_code_nullable", {})
    const sortPostalCodes = (values: (string | null)[]) =>
      values.toSorted((left, right) =>
        left === null ? -1 : right === null ? 1 : left.localeCompare(right),
      )
    expect(sortPostalCodes(typedPostalCodes)).toEqual(sortPostalCodes(directPostalCodes))
    expect(typedPostalCodes).toHaveLength(2)
    expect(await bound.distinct("shipping.postalCode", {})).toEqual(["10558"])
    expect(await bound.distinct("customerId", { customerId: "missing" })).toEqual([])
    const nestedDottedFilter = { "shipping.postalCode": "10558" }
    const nestedDottedCallIndex = distinct.mock.calls.length
    expect(await bound.distinct("customerId", nestedDottedFilter)).toEqual(["c1"])
    expect(
      await native.distinct("customer_id", { "shipping_address.postal_code": "10558" }),
    ).toEqual(["c1"])
    expect(distinct.mock.calls[nestedDottedCallIndex]!.slice(0, 2)).toStrictEqual([
      "customer_id",
      { "shipping_address.postal_code": "10558" },
    ])
    const nestedFilter = { shipping: { $ne: null } }
    const nestedFilterCallIndex = distinct.mock.calls.length
    expect(sortPostalCodes(await bound.distinct("shipping.postalCode", nestedFilter))).toEqual(
      sortPostalCodes(
        await native.distinct("shipping_address.postal_code", {
          shipping_address: { $ne: null },
        }),
      ),
    )
    expect(distinct.mock.calls[nestedFilterCallIndex]!.slice(0, 2)).toStrictEqual([
      "shipping_address.postal_code",
      { shipping_address: { $ne: null } },
    ])

    const sessionCountCall = countDocuments.mock.calls.find(
      ([filter]) => filter!.customer_id === "c1",
    )
    expect(sessionCountCall![0]).toStrictEqual({ customer_id: "c1" })
    expect(distinct.mock.calls[0]!.slice(0, 2)).toStrictEqual(["customer_id", {}])
    expect(
      distinct.mock.calls.some(
        ([path, filter]) =>
          path === "shipping_address.postal_code_nullable" && Object.keys(filter).length === 0,
      ),
    ).toBe(true)
    expect(distinct.mock.calls[0]![2].session).toBe(session)
    expect(sessionCountCall![1]!.session).toBe(session)
    const distinctCommand = commands.find(
      (event) =>
        event.commandName === "distinct" && event.command.distinct === "count_distinct_orders",
    )!.command
    expect(distinctCommand.key).toBe("customer_id")
    expect(distinctCommand.query).toStrictEqual({})
    expect(distinctCommand.lsid).toStrictEqual(session.id)
  } finally {
    await session.endSession()
  }
})

it("rejects invalid count and distinct inputs before calling the driver", async () => {
  const definition = api.collection("invalid_count_distinct_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }).optional(),
    addresses: api.array(api.object({ postalCode: api.string("postal_code") })),
    tags: api.array(api.string()),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const countDocuments = vi.spyOn(api.Collection.prototype, "countDocuments")
  const distinct = vi.spyOn(api.Collection.prototype, "distinct")
  // @ts-expect-error invalid count or distinct arguments
  await expect(bound.countDocuments({ customerId: 42 })).rejects.toMatchObject({
    operation: "countDocuments",
    phase: "input",
    path: "customerId",
    storedPath: "customer_id",
    reason: "typeMismatch",
  })
  // @ts-expect-error invalid count or distinct arguments
  await expect(bound.distinct("shipping", {})).rejects.toMatchObject({
    operation: "distinct",
    phase: "input",
    path: "shipping",
    storedPath: "shipping_address",
    reason: "unsupportedDistinctPath",
  })
  // @ts-expect-error invalid count or distinct arguments
  await expect(bound.distinct("tags", {})).rejects.toMatchObject({
    operation: "distinct",
    phase: "input",
    reason: "unsupportedDistinctPath",
  })
  // @ts-expect-error invalid count or distinct arguments
  await expect(bound.distinct("addresses.postalCode", {})).rejects.toMatchObject({
    operation: "distinct",
    phase: "input",
    path: "addresses.postalCode",
    storedPath: "addresses",
    reason: "unsupportedDistinctPath",
  })
  await expect(
    // @ts-expect-error invalid count or distinct arguments
    bound.distinct("shipping.postalCode", { customer_id: "c1" }),
  ).rejects.toMatchObject({
    operation: "distinct",
    phase: "input",
    path: "customer_id",
    reason: "unknownField",
  })
  // @ts-expect-error invalid count or distinct arguments
  await expect(bound.countDocuments({}, { skip: 1 })).rejects.toMatchObject({
    operation: "countDocuments",
    phase: "input",
    path: "skip",
    reason: "unsupportedOption",
  })
  // @ts-expect-error invalid count or distinct arguments
  await expect(bound.distinct("customerId", {}, { limit: 1 })).rejects.toMatchObject({
    operation: "distinct",
    phase: "input",
    path: "limit",
    reason: "unsupportedOption",
  })
  expect(countDocuments).not.toHaveBeenCalled()
  expect(distinct).not.toHaveBeenCalled()
})

it("rejects a malformed distinct scalar as a whole with mapped validation details", async () => {
  const definition = api.collection("invalid_distinct_result_orders", {
    id: api.objectId("_id"),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  await first.collection("invalid_distinct_result_orders").insertOne({
    _id: new api.ObjectId(),
    shipping_address: { postal_code: 10558 },
  })
  const error = await validationError(bound.distinct("shipping.postalCode", {}))
  expect(error).toMatchObject({
    operation: "distinct",
    phase: "result",
    path: "shipping.postalCode",
    storedPath: "shipping_address.postal_code",
    reason: "typeMismatch",
    expected: "string",
    actual: "number",
  })
})

it("rejects undefined and later invalid distinct values with their zero-based result index", async () => {
  const definition = api.collection("invalid_distinct_array_orders", {
    id: api.objectId("_id"),
    label: api.string("stored_label"),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const distinct = vi.spyOn(api.Collection.prototype, "distinct")
  try {
    distinct.mockResolvedValueOnce(["valid", undefined])
    const missing = await validationError(bound.distinct("label", {}))
    expect(missing).toMatchObject({
      operation: "distinct",
      phase: "result",
      path: "label",
      storedPath: "stored_label",
      rowIndex: 1,
      reason: "typeMismatch",
      expected: "string",
      actual: "undefined",
    })
    distinct.mockResolvedValueOnce(["valid", 42])
    const laterInvalid = await validationError(bound.distinct("label", {}))
    expect(laterInvalid).toMatchObject({
      operation: "distinct",
      phase: "result",
      path: "label",
      rowIndex: 1,
      expected: "string",
      actual: "number",
    })
  } finally {
    distinct.mockRestore()
  }
})

it("uses standard BSON decoding for distinct values despite client useBigInt64", async () => {
  const bigClient = new api.MongoClient(process.env.MONGODB_URI!, { useBigInt64: true })
  await bigClient.connect()
  try {
    const bigDb = bigClient.db(first.databaseName)
    const bigId = new api.ObjectId()
    await bigDb
      .collection("distinct_bigint_orders")
      .insertOne({ _id: bigId, amount: api.Long.fromString("45") })
    const typed = api.mongoshape(bigDb, {
      schema: {
        orders: api.collection("distinct_bigint_orders", {
          id: api.objectId("_id"),
          amount: api.number(),
        }),
      },
    }).orders
    expect(await typed.distinct("amount", {})).toEqual([45])
    expect(await bigDb.collection("distinct_bigint_orders").distinct("amount", {})).toEqual([45n])
  } finally {
    await bigClient.close()
  }
})
