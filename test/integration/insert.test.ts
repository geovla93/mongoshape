import type { Collection } from "mongodb"
import { it, expect, vi } from "vitest"
import { api, orders } from "../helpers/installed.ts"
import { useDatabase, bind, validationError } from "../helpers/database.ts"

const { client, first, commands } = useDatabase()

it("inserts required scalar fields and round-trips the driver BSON values", async () => {
  const scalar = api.collection("scalar_orders", {
    id: api.objectId("_id"),
    label: api.string("label_text"),
    amount: api.number(),
    enabled: api.boolean(),
    createdAt: api.date("created_at"),
    status: api.oneOf("status_text", ["open", "paid"]),
    price: api.decimal128(),
    payload: api.binary(),
    token: api.uuid(),
  })
  const bound = api.mongoshape(first, { schema: { scalar } }).scalar
  const createdAt = new Date("2026-03-04T05:06:07.000Z")
  const price = api.Decimal128.fromString("12.50")
  const payload = new api.Binary(Buffer.from([0, 1, 2]))
  const token = new api.UUID()
  const input = {
    label: "kept",
    amount: 45,
    enabled: true,
    createdAt,
    status: "paid",
    price,
    payload,
    token,
  } as const
  const id = await bound.insertOne(input)
  expect(id).toBeInstanceOf(api.ObjectId)
  expect(input).toStrictEqual({
    label: "kept",
    amount: 45,
    enabled: true,
    createdAt,
    status: "paid",
    price,
    payload,
    token,
  })
  expect(await bound.findOne({ id })).toStrictEqual({
    id,
    label: "kept",
    amount: 45,
    enabled: true,
    createdAt,
    status: "paid",
    price,
    payload,
    token,
  })
  expect(await first.collection("scalar_orders").findOne({ _id: id })).toStrictEqual({
    _id: id,
    label_text: "kept",
    amount: 45,
    enabled: true,
    created_at: createdAt,
    status_text: "paid",
    price,
    payload,
    token,
  })
})

it("preserves a supplied ID, requires ordinary ObjectId fields and validates before a driver call", async () => {
  const scalar = api.collection("scalar_ids", {
    id: api.objectId("_id"),
    reference: api.objectId("reference_id"),
    label: api.string(),
  })
  const bound = api.mongoshape(first, { schema: { scalar } }).scalar
  const suppliedId = new api.ObjectId()
  const reference = new api.ObjectId()
  const inserted = await bound.insertOne({ id: suppliedId, reference, label: "ok" })
  expect(inserted).toBe(suppliedId)
  const before = commands.filter((event) => event.commandName === "insert").length
  // @ts-expect-error invalid insert input
  const err = await validationError(bound.insertOne({ reference: "bad", label: "bad" }))
  expect(err).toMatchObject({
    operation: "insertOne",
    phase: "input",
    path: "reference",
    expected: "objectId",
    actual: "string",
  })
  expect(commands.filter((event) => event.commandName === "insert")).toHaveLength(before)
})

it("generates distinct IDs without mutating frozen input and accepts an unmapped root spelling", async () => {
  const scalar = api.collection("scalar_unmapped_root", {
    _id: api.objectId(),
    label: api.string(),
  })
  const bound = api.mongoshape(first, { schema: { scalar } }).scalar
  const inputA = Object.freeze({ label: "a" })
  const inputB = Object.freeze({ label: "b" })
  const [a, b] = await Promise.all([bound.insertOne(inputA), bound.insertOne(inputB)])
  expect(a).toBeInstanceOf(api.ObjectId)
  expect(b).toBeInstanceOf(api.ObjectId)
  expect(a.equals(b)).toBe(false)
  expect(inputA).toStrictEqual({ label: "a" })
  expect(inputB).toStrictEqual({ label: "b" })
  expect(await bound.findOne({ _id: a })).toStrictEqual({ _id: a, label: "a" })
  const imported = new api.ObjectId()
  expect(await bound.insertOne({ _id: imported, label: "imported" })).toBe(imported)
  expect(await bound.findOne({ _id: imported })).toStrictEqual({
    _id: imported,
    label: "imported",
  })
})

it("does not call the driver for hidden keys, invalid scalar values or unsupported options", async () => {
  const scalar = api.collection("scalar_invalid_inputs", {
    id: api.objectId("_id"),
    label: api.string(),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]),
    token: api.uuid(),
  })
  const bound = api.mongoshape(first, { schema: { scalar } }).scalar
  const spy = vi.spyOn(api.Collection.prototype, "insertOne")
  const hidden = { label: "x", amount: 1, status: "open", token: new api.UUID() }
  Object.defineProperty(hidden, "hidden", { value: true, enumerable: false })
  const symbol = Symbol("hidden")
  const cases = [
    { label: "x", amount: "1", status: "open", token: new api.UUID() },
    { label: "x", amount: 1, status: "pending", token: new api.UUID() },
    { label: "x", amount: 1, status: "open", token: new api.Binary() },
    { label: "x", amount: 1, status: "open", token: new api.UUID(), id: undefined },
    hidden,
    Object.assign(
      { label: "x", amount: 1, status: "open", token: new api.UUID() },
      { [symbol]: true },
    ),
  ]
  try {
    for (const input of cases)
      // @ts-expect-error invalid insert input
      await expect(bound.insertOne(input)).rejects.toBeInstanceOf(api.MongoShapeValidationError)
    await expect(
      bound.insertOne(
        { label: "x", amount: 1, status: "open", token: new api.UUID() },
        // @ts-expect-error insert options do not accept projections
        { projection: {} },
      ),
    ).rejects.toBeInstanceOf(api.MongoShapeValidationError)
    expect(spy).not.toHaveBeenCalled()
  } finally {
    spy.mockRestore()
  }
})

it("maps two application names to distinct stored scalar fields exactly once", async () => {
  const mapped = api.collection("mapped_scalar", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    customer_id: api.string("legacy_id"),
  })
  const bound = api.mongoshape(first, { schema: { mapped } }).mapped
  const customer = "current-value",
    legacy = "legacy-value"
  const id = await bound.insertOne({ customerId: customer, customer_id: legacy })
  expect(await bound.findOne({ id })).toStrictEqual({
    id,
    customerId: customer,
    customer_id: legacy,
  })
  expect(await first.collection("mapped_scalar").findOne({ _id: id })).toStrictEqual({
    _id: id,
    customer_id: customer,
    legacy_id: legacy,
  })
})

it("forwards insert sessions and rejects unsupported insert arguments before driver calls", async () => {
  const bound = bind(first)
  const session = client.startSession()
  try {
    const driverInsert = api.Collection.prototype.insertOne
    const identitySpy = vi
      .spyOn(api.Collection.prototype, "insertOne")
      .mockImplementation(function (this: Collection, document, options) {
        expect(options!.session).toBe(session)
        return driverInsert.call(this, document, options)
      })
    await bound.insertOne({ customerId: "session-customer", amount: 1 }, { session })
    identitySpy.mockRestore()
    const event = commands.findLast((item) => item.commandName === "insert")
    expect(event!.command.lsid).toEqual(session.id)
    const before = commands.filter((item) => item.commandName === "insert").length
    await expect(
      // @ts-expect-error insert options do not accept projections
      bound.insertOne({ customerId: "x", amount: 1 }, { session, projection: {} }),
    ).rejects.toMatchObject({ phase: "input", path: "projection" })
    await expect(
      // @ts-expect-error invalid insert input
      bound.insertOne({ customerId: "x", amount: 1 }, { session: {} }),
    ).rejects.toMatchObject({ phase: "input", path: "session" })
    await expect(
      // @ts-expect-error invalid insert input
      bound.insertOne({ customerId: "x", amount: 1 }, {}, "extra"),
    ).rejects.toMatchObject({ phase: "input", path: "arguments" })
    await expect(
      // @ts-expect-error invalid insert input
      bound.insertOne({ customerId: "x", amount: 1, hidden: true }),
    ).rejects.toMatchObject({ operation: "insertOne", phase: "input", path: "hidden" })
    // @ts-expect-error invalid insert input
    await expect(bound.insertOne({ customerId: "x" })).rejects.toMatchObject({
      operation: "insertOne",
      phase: "input",
      path: "amount",
      reason: "missingField",
    })
    expect(commands.filter((item) => item.commandName === "insert")).toHaveLength(before)
  } finally {
    await session.endSession()
  }
})

it("rejects inherited unacknowledged writes and controlled unacknowledged results", async () => {
  let defaultRuns = 0
  const guardedDefinition = api.collection("guarded_defaults", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]).default(() => {
      defaultRuns++
      return "open"
    }),
  })
  const unackClient = new api.MongoClient(process.env.MONGODB_URI!, { writeConcern: { w: 0 } })
  await unackClient.connect()
  const unackDb = unackClient.db(first.databaseName)
  const unack = api.mongoshape(unackDb, { schema: { shopOrders: orders } }).shopOrders
  const unackDefaults = api.mongoshape(unackDb, {
    schema: { guarded: guardedDefinition },
  }).guarded
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
  try {
    const error = await validationError(unack.insertOne({ customerId: "never", amount: 2 }))
    expect(error).toMatchObject({ operation: "insertOne", phase: "input", path: "writeConcern" })
    expect(insertSpy).not.toHaveBeenCalled()
    await expect(unackDefaults.insertOne({ customerId: "never", amount: 2 })).rejects.toMatchObject(
      { phase: "input", path: "writeConcern" },
    )
    expect(defaultRuns).toBe(0)
    expect(await unack.findOne({ id: new api.ObjectId() })).toBeNull()
    const acknowledgedDb = unackClient.db(first.databaseName, { writeConcern: { w: 1 } })
    const acknowledged = api.mongoshape(acknowledgedDb, {
      schema: { shopOrders: orders },
    }).shopOrders
    const acknowledgedId = await acknowledged.insertOne({ customerId: "acknowledged", amount: 3 })
    expect(await acknowledged.findOne({ id: acknowledgedId })).toMatchObject({
      customerId: "acknowledged",
      amount: 3,
    })
    const transactionSession = unackClient.startSession()
    try {
      transactionSession.startTransaction({ writeConcern: { w: "majority" } })
      const transactionId = await unack.insertOne(
        { customerId: "transaction-ack", amount: 4 },
        { session: transactionSession },
      )
      await transactionSession.commitTransaction()
      expect(await acknowledged.findOne({ id: transactionId })).toMatchObject({
        customerId: "transaction-ack",
        amount: 4,
      })
    } finally {
      await transactionSession.endSession()
    }
  } finally {
    insertSpy.mockRestore()
    await unackClient.close()
  }
  const resultSpy = vi
    .spyOn(api.Collection.prototype, "insertOne")
    .mockResolvedValueOnce({ acknowledged: false, insertedId: new api.ObjectId() })
  try {
    const controlled = await validationError(
      bind(first).insertOne({ customerId: "never", amount: 2 }),
    )
    expect(controlled).toMatchObject({
      operation: "insertOne",
      phase: "result",
      reason: "unacknowledged",
    })
  } finally {
    resultSpy.mockRestore()
  }
})

it("propagates original insert driver errors unchanged", async () => {
  const failure = new Error("driver insert failed")
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne").mockRejectedValueOnce(failure)
  try {
    await expect(bind(first).insertOne({ customerId: "c", amount: 1 })).rejects.toBe(failure)
  } finally {
    insertSpy.mockRestore()
  }
})

it("keeps useBigInt64 driver decoding intact and rejects Long as a number field", async () => {
  const bigClient = new api.MongoClient(process.env.MONGODB_URI!, { useBigInt64: true })
  await bigClient.connect()
  try {
    const bigDb = bigClient.db(first.databaseName)
    const bigId = new api.ObjectId()
    await bigDb
      .collection("orders")
      .insertOne({ _id: bigId, customer_id: "bigint", amount: api.Long.fromString("45") })
    const direct = await bigDb.collection("orders").findOne({ _id: bigId })
    expect(direct!.amount).toBe(45n)
    const typed = api.mongoshape(bigDb, { schema: { shopOrders: orders } }).shopOrders
    expect((await typed.findOne({ id: bigId }))!.amount).toBe(45)
    expect((await bigDb.collection("orders").findOne({ _id: bigId }))!.amount).toBe(45n)
    const unsafeId = new api.ObjectId()
    await bigDb.collection("orders").insertOne({
      _id: unsafeId,
      customer_id: "unsafe",
      amount: api.Long.fromString("9007199254740993"),
    })
    const unsafe = await validationError(typed.findOne({ id: unsafeId }))
    expect(unsafe).toMatchObject({
      phase: "result",
      path: "amount",
      expected: "number",
      actual: "Long",
    })
  } finally {
    await bigClient.close()
  }
})
