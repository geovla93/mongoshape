import type { Collection } from "mongodb"
import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, bind, validationError } from "../helpers/database.ts"

const { client, first, commands } = useDatabase()

it("inserts an ordered batch and returns generated and supplied IDs in input order", async () => {
  const bound = bind(first)
  const suppliedId = new api.ObjectId()
  const firstInput = { customerId: "batch-first", amount: 45 }
  const secondInput = { id: suppliedId, customerId: "batch-second", amount: 30 }
  const session = client.startSession()
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
  try {
    const ids = await bound.insertMany([firstInput, secondInput], { session })
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBeInstanceOf(api.ObjectId)
    expect(ids[1]).toBe(suppliedId)
    expect(await first.collection("orders").findOne({ _id: ids[0]! })).toStrictEqual({
      _id: ids[0],
      customer_id: "batch-first",
      amount: 45,
    })
    expect(await first.collection("orders").findOne({ _id: ids[1]! })).toStrictEqual({
      _id: suppliedId,
      customer_id: "batch-second",
      amount: 30,
    })
    expect(firstInput).toStrictEqual({ customerId: "batch-first", amount: 45 })
    expect(secondInput).toStrictEqual({ id: suppliedId, customerId: "batch-second", amount: 30 })
    expect(insertSpy).toHaveBeenCalledTimes(1)
    expect(insertSpy.mock.calls[0]![1]!.session).toBe(session)
    const event = commands.findLast((item) => item.commandName === "insert")
    expect(event!.command.lsid).toEqual(session.id)
    expect(event!.command.ordered).toBe(true)
  } finally {
    insertSpy.mockRestore()
    await session.endSession()
  }
})

it("returns the driver's positional IDs only after acknowledgement", async () => {
  const firstId = new api.ObjectId()
  const secondId = new api.ObjectId()
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany").mockResolvedValueOnce({
    acknowledged: true,
    insertedCount: 2,
    insertedIds: { 0: firstId, 1: secondId },
  })
  try {
    await expect(
      bind(first).insertMany([
        { customerId: "driver-id-one", amount: 1 },
        { customerId: "driver-id-two", amount: 2 },
      ]),
    ).resolves.toStrictEqual([firstId, secondId])
    expect(insertSpy).toHaveBeenCalledTimes(1)
  } finally {
    insertSpy.mockRestore()
  }
})

it("preflights the whole batch before defaults or driver calls and reports the failing index", async () => {
  let defaultRuns = 0
  const definition = api.collection("batch_preflight", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]).default(() => {
      defaultRuns++
      return "open"
    }),
  })
  const bound = api.mongoshape(first, { schema: { batch: definition } }).batch
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
  try {
    const error = await validationError(
      bound.insertMany([
        { customerId: "valid", amount: 1 },
        // @ts-expect-error invalid batch input
        { customerId: "invalid", amount: "secret" },
      ]),
    )
    expect(error).toMatchObject({
      operation: "insertMany",
      phase: "input",
      rowIndex: 1,
      path: "amount",
      reason: "typeMismatch",
      expected: "number",
      actual: "string",
    })
    expect(error.message).not.toContain("secret")
    expect(defaultRuns).toBe(0)
    expect(insertSpy).not.toHaveBeenCalled()
    const lateExtra = await validationError(
      // @ts-expect-error invalid batch input
      bound.insertMany([
        { customerId: "valid-again", amount: 1 },
        { customerId: "hidden", amount: 2, extra: true },
      ]),
    )
    expect(lateExtra).toMatchObject({ phase: "input", rowIndex: 1, path: "extra" })
    const lateUndefined = await validationError(
      bound.insertMany([
        { customerId: "valid-again", amount: 1 },
        // @ts-expect-error invalid batch input
        { customerId: "undefined", amount: 2, status: undefined },
      ]),
    )
    expect(lateUndefined).toMatchObject({ phase: "input", rowIndex: 1, path: "status" })
    const lateMissing = await validationError(
      bound.insertMany([
        { customerId: "valid-again", amount: 1 },
        // @ts-expect-error invalid batch input
        { customerId: "missing-required" },
      ]),
    )
    expect(lateMissing).toMatchObject({
      phase: "input",
      rowIndex: 1,
      path: "amount",
      reason: "missingField",
    })
    const unsupportedOrdered = await validationError(
      bound.insertMany([{ customerId: "unsupported-option", amount: 1 }], {
        // @ts-expect-error invalid batch input
        ordered: false,
      }),
    )
    expect(unsupportedOrdered).toMatchObject({
      operation: "insertMany",
      phase: "input",
      path: "ordered",
    })
    const sparse: { customerId: string; amount: number }[] = []
    sparse.length = 2
    sparse[1] = { customerId: "sparse", amount: 2 }
    const sparseError = await validationError(bound.insertMany(sparse))
    expect(sparseError).toMatchObject({ phase: "input", rowIndex: 0, path: "inputs.0" })
    const lateAccessor = [{ customerId: "earlier-invalid", amount: "secret" }]
    Object.defineProperty(lateAccessor, "1", {
      get: () => ({ customerId: "accessor", amount: 1 }),
    })
    lateAccessor.length = 2
    // @ts-expect-error invalid batch input
    const earlierError = await validationError(bound.insertMany(lateAccessor))
    expect(earlierError).toMatchObject({
      phase: "input",
      rowIndex: 0,
      path: "amount",
      reason: "typeMismatch",
    })
    expect(defaultRuns).toBe(0)
    expect(insertSpy).not.toHaveBeenCalled()
    // @ts-expect-error invalid batch input
    await expect(bound.insertMany([])).rejects.toMatchObject({
      operation: "insertMany",
      phase: "input",
      path: "inputs",
    })
    expect(defaultRuns).toBe(0)
    expect(insertSpy).not.toHaveBeenCalled()
  } finally {
    insertSpy.mockRestore()
  }
})

it("applies batch defaults once per omission with independent mutable values", async () => {
  let factoryRuns = 0
  const definition = api.collection("batch_defaults", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    tags: api.array(api.string()).default(() => {
      factoryRuns++
      return []
    }),
  })
  const bound = api.mongoshape(first, { schema: { batch: definition } }).batch
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
  try {
    const ids = await bound.insertMany([
      { customerId: "default-one" },
      { customerId: "default-two", tags: ["supplied"] },
      { customerId: "default-three" },
    ])
    expect(ids).toHaveLength(3)
    expect(factoryRuns).toBe(2)
    expect(insertSpy).toHaveBeenCalledTimes(1)
    const [documents, options] = insertSpy.mock.calls[0]!
    expect(options!.ordered).toBe(true)
    expect(documents.map(({ tags }) => tags)).toEqual([[], ["supplied"], []])
    expect(documents[0].tags).not.toBe(documents[2].tags)
    documents[0].tags.push("mutated")
    expect(documents[2].tags).toEqual([])
    expect(await bound.findOne({ id: ids[2]! })).toStrictEqual({
      id: ids[2],
      customerId: "default-three",
      tags: [],
    })
  } finally {
    insertSpy.mockRestore()
  }
})

it("reports a bad later default before calling the driver", async () => {
  let runs = 0
  const definition = api.collection("batch_bad_default", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    // @ts-expect-error invalid default factory
    status: api.string().default(() => {
      runs++
      return runs === 1 ? "open" : 42
    }),
  })
  const bound = api.mongoshape(first, { schema: { batch: definition } }).batch
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
  try {
    const error = await validationError(
      bound.insertMany([
        { customerId: "first-default", amount: 1 },
        { customerId: "second-default", amount: 2 },
      ]),
    )
    expect(error).toMatchObject({
      operation: "insertMany",
      phase: "default",
      rowIndex: 1,
      path: "status",
      reason: "typeMismatch",
      expected: "string",
      actual: "number",
    })
    expect(runs).toBe(2)
    expect(insertSpy).not.toHaveBeenCalled()
  } finally {
    insertSpy.mockRestore()
  }
})

it("reports mapped nested batch defaults and preserves the failing row", async () => {
  let runs = 0
  const definition = api.collection("batch_nested_default", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    billing: api
      .object("billing_address", { postalCode: api.string("postal_code") })
      // @ts-expect-error invalid default factory
      .default(() => {
        runs++
        return { postalCode: runs === 1 ? "valid" : 42 }
      }),
  })
  const bound = api.mongoshape(first, { schema: { batch: definition } }).batch
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
  try {
    const error = await validationError(
      bound.insertMany([{ customerId: "first" }, { customerId: "bad-default" }]),
    )
    expect(error).toMatchObject({
      operation: "insertMany",
      phase: "default",
      rowIndex: 1,
      path: "billing.postalCode",
      storedPath: "billing_address.postal_code",
      reason: "typeMismatch",
      expected: "string",
      actual: "number",
    })
    expect(runs).toBe(2)
    expect(insertSpy).not.toHaveBeenCalled()
  } finally {
    insertSpy.mockRestore()
  }
})

it("stops ordered batches on duplicate keys and propagates the driver's partial error", async () => {
  const bound = bind(first)
  const duplicateId = new api.ObjectId()
  await first
    .collection("orders")
    .insertOne({ _id: duplicateId, customer_id: "existing", amount: 5 })
  const firstNewId = new api.ObjectId()
  const thirdId = new api.ObjectId()
  let driverFailure
  const driverInsertMany = api.Collection.prototype.insertMany
  const driverSpy = vi
    .spyOn(api.Collection.prototype, "insertMany")
    .mockImplementation(async function (this: Collection, ...args) {
      try {
        return await driverInsertMany.apply(this, args)
      } catch (error) {
        driverFailure = error
        throw error
      }
    })
  let failure
  let driverCallCount = 0
  try {
    await bound.insertMany([
      { id: firstNewId, customerId: "batch-new-first", amount: 1 },
      { id: duplicateId, customerId: "batch-duplicate", amount: 2 },
      { id: thirdId, customerId: "batch-new-third", amount: 3 },
    ])
  } catch (error) {
    failure = error
  } finally {
    driverCallCount = driverSpy.mock.calls.length
    driverSpy.mockRestore()
  }
  expect(failure).toBeInstanceOf(api.MongoBulkWriteError)
  if (!(failure instanceof api.MongoBulkWriteError)) throw failure
  expect(failure).toBe(driverFailure)
  expect(failure.code).toBe(11000)
  expect(failure.writeErrors).toMatchObject([expect.objectContaining({ index: 1 })])
  expect(failure.result.insertedCount).toBe(1)
  expect(driverCallCount).toBe(1)
  expect(await first.collection("orders").findOne({ _id: firstNewId })).toMatchObject({
    customer_id: "batch-new-first",
  })
  expect(await first.collection("orders").findOne({ _id: duplicateId })).toMatchObject({
    customer_id: "existing",
  })
  expect(await first.collection("orders").findOne({ _id: thirdId })).toBeNull()
})

it("does not retry or roll back after a controlled network failure", async () => {
  const id = new api.ObjectId()
  const networkFailure = new Error("connection closed after write")
  const driverInsertMany = api.Collection.prototype.insertMany
  const insertSpy = vi
    .spyOn(api.Collection.prototype, "insertMany")
    .mockImplementationOnce(async function (this: Collection, ...args) {
      await driverInsertMany.apply(this, args)
      throw networkFailure
    })
  try {
    await expect(
      bind(first).insertMany([{ id, customerId: "network-outcome-unknown", amount: 1 }]),
    ).rejects.toBe(networkFailure)
    expect(insertSpy).toHaveBeenCalledTimes(1)
    expect(await first.collection("orders").findOne({ _id: id })).toMatchObject({
      customer_id: "network-outcome-unknown",
    })
  } finally {
    insertSpy.mockRestore()
  }
})

it("rejects an unacknowledged batch result without returning IDs", async () => {
  const insertSpy = vi
    .spyOn(api.Collection.prototype, "insertMany")
    .mockResolvedValueOnce({ acknowledged: false, insertedCount: 0, insertedIds: {} })
  try {
    await expect(
      bind(first).insertMany([{ customerId: "unacknowledged", amount: 1 }]),
    ).rejects.toMatchObject({
      operation: "insertMany",
      phase: "result",
      reason: "unacknowledged",
    })
  } finally {
    insertSpy.mockRestore()
  }
})

it("rejects inherited unacknowledged batch concern before defaults or driver calls", async () => {
  let defaultRuns = 0
  const definition = api.collection("batch_unacknowledged", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.string().default(() => {
      defaultRuns++
      return "open"
    }),
  })
  const unacknowledgedClient = new api.MongoClient(process.env.MONGODB_URI!, {
    writeConcern: { w: 0 },
  })
  await unacknowledgedClient.connect()
  const bound = api.mongoshape(unacknowledgedClient.db(first.databaseName), {
    schema: { batch: definition },
  }).batch
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
  try {
    await expect(bound.insertMany([{ customerId: "never" }])).rejects.toMatchObject({
      operation: "insertMany",
      phase: "input",
      path: "writeConcern",
      reason: "unacknowledgedWrite",
    })
    expect(defaultRuns).toBe(0)
    expect(insertSpy).not.toHaveBeenCalled()
  } finally {
    insertSpy.mockRestore()
    await unacknowledgedClient.close()
  }
})

it("allows an acknowledged database override and acknowledged transaction over inherited w:0", async () => {
  const unacknowledgedClient = new api.MongoClient(process.env.MONGODB_URI!, {
    writeConcern: { w: 0 },
  })
  await unacknowledgedClient.connect()
  const definition = api.collection("batch_acknowledged_override", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
  })
  const db = unacknowledgedClient.db(first.databaseName)
  const bound = api.mongoshape(db, { schema: { batch: definition } }).batch
  const acknowledgedDb = api.mongoshape(
    unacknowledgedClient.db(first.databaseName, { writeConcern: { w: 1 } }),
    { schema: { batch: definition } },
  ).batch
  try {
    const ids = await acknowledgedDb.insertMany([{ customerId: "db-override" }])
    expect(await bound.findOne({ id: ids[0]! })).toStrictEqual({
      id: ids[0],
      customerId: "db-override",
    })
    const session = unacknowledgedClient.startSession()
    try {
      session.startTransaction({ writeConcern: { w: "majority" } })
      const transactionIds = await bound.insertMany([{ customerId: "transaction-override" }], {
        session,
      })
      await session.commitTransaction()
      expect(await acknowledgedDb.findOne({ id: transactionIds[0]! })).toStrictEqual({
        id: transactionIds[0],
        customerId: "transaction-override",
      })
    } finally {
      await session.endSession()
    }
  } finally {
    await unacknowledgedClient.close()
  }
})
