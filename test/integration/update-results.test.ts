import type { ObjectId } from "mongodb"
import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { client, first, id } = useDatabase()

it("shares the caller's session with a direct audit insert and preserves driver failures", async () => {
  const definition = api.collection("transactional_updates", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
  })
  const native = first.collection("transactional_updates")
  const audit = first.collection("transactional_update_audit")
  const committedId = new api.ObjectId()
  const abortedId = new api.ObjectId()
  await native.insertMany([
    { _id: committedId, status: "open" },
    { _id: abortedId, status: "open" },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const updateSpy = vi.spyOn(api.Collection.prototype, "updateOne")
  const run = async (id: ObjectId, shouldCommit: boolean) => {
    const session = client.startSession()
    session.startTransaction()
    try {
      await bound.updateOne({ id }, { $set: { status: "paid" } }, { session })
      await audit.insertOne({ orderId: id }, { session })
      if (shouldCommit) await session.commitTransaction()
      else await session.abortTransaction()
    } finally {
      await session.endSession()
    }
  }
  await run(committedId, true)
  await run(abortedId, false)
  expect(await native.findOne({ _id: committedId })).toMatchObject({ status: "paid" })
  expect(await native.findOne({ _id: abortedId })).toMatchObject({ status: "open" })
  expect(await audit.countDocuments({ orderId: committedId })).toBe(1)
  expect(await audit.countDocuments({ orderId: abortedId })).toBe(0)
  expect(updateSpy.mock.calls.slice(-2).every((call) => call[2]?.session)).toBe(true)
})

it("preserves update driver errors and rejects unacknowledged results", async () => {
  const definition = api.collection("update_result_errors", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const errorId = new api.ObjectId()
  const updateSpy = vi.spyOn(api.Collection.prototype, "updateOne")
  const driverError = new api.MongoServerError({ message: "controlled update failure", code: 91 })
  updateSpy.mockRejectedValueOnce(driverError)
  await expect(bound.updateOne({ id: errorId }, { $set: { status: "open" } })).rejects.toBe(
    driverError,
  )
  updateSpy.mockImplementationOnce(async () => ({
    acknowledged: false,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  }))
  await expect(
    bound.updateOne({ id: errorId }, { $set: { status: "open" } }),
  ).rejects.toMatchObject({
    operation: "updateOne",
    phase: "result",
    reason: "unacknowledged",
  })
})

it("rejects inherited unacknowledged update concern before contacting the driver", async () => {
  const unacknowledgedClient = new api.MongoClient(process.env.MONGODB_URI!, {
    writeConcern: { w: 0 },
  })
  await unacknowledgedClient.connect()
  try {
    const definition = api.collection("unacknowledged_updates", {
      id: api.objectId("_id"),
      status: api.string().optional().default("open"),
    })
    const bound = api.mongoshape(unacknowledgedClient.db(first.databaseName), {
      schema: { orders: definition },
    }).orders
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")
    const oneError = await validationError(bound.updateOne({ id }, { $set: { status: "paid" } }))
    const manyError = await validationError(bound.updateMany({}, { $set: { status: "paid" } }))
    expect(oneError).toMatchObject({
      operation: "updateOne",
      path: "writeConcern",
      reason: "unacknowledgedWrite",
    })
    expect(manyError).toMatchObject({
      operation: "updateMany",
      path: "writeConcern",
      reason: "unacknowledgedWrite",
    })
    expect(updateOneSpy).not.toHaveBeenCalled()
    expect(updateManySpy).not.toHaveBeenCalled()
    const acknowledgedDatabase = unacknowledgedClient.db(first.databaseName, {
      writeConcern: { w: 1 },
    })
    const acknowledgedId = new api.ObjectId()
    await acknowledgedDatabase
      .collection("unacknowledged_updates")
      .insertOne({ _id: acknowledgedId, status: "open" })
    const acknowledgedBound = api.mongoshape(acknowledgedDatabase, {
      schema: { orders: definition },
    }).orders
    expect(
      await acknowledgedBound.updateOne({ id: acknowledgedId }, { $set: { status: "paid" } }),
    ).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 1,
    })

    const transactionalId = new api.ObjectId()
    await acknowledgedDatabase
      .collection("unacknowledged_updates")
      .insertOne({ _id: transactionalId, status: "open" })
    const transactionSession = unacknowledgedClient.startSession()
    const transactionSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    try {
      transactionSession.startTransaction({ writeConcern: { w: 1 } })
      expect(
        await bound.updateOne(
          { id: transactionalId },
          { $set: { status: "paid" } },
          { session: transactionSession },
        ),
      ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
      expect(transactionSpy.mock.calls.at(-1)?.[2]?.session).toBe(transactionSession)
      await transactionSession.commitTransaction()
    } finally {
      await transactionSession.endSession()
    }
    expect(
      await acknowledgedDatabase
        .collection("unacknowledged_updates")
        .findOne({ _id: transactionalId }),
    ).toMatchObject({ status: "paid" })
  } finally {
    await unacknowledgedClient.close()
  }
})

it("preserves a multi-update driver error and its partial result by identity", async () => {
  const definition = api.collection("multi_update_driver_error", {
    id: api.objectId("_id"),
    status: api.string(),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const partialResult = { modifiedCount: 1 }
  const driverError = Object.assign(
    new api.MongoServerError({ message: "controlled multi-update failure", code: 91 }),
    { result: partialResult },
  )
  const updateManySpy = vi
    .spyOn(api.Collection.prototype, "updateMany")
    .mockRejectedValueOnce(driverError)

  await expect(bound.updateMany({}, { $set: { status: "paid" } })).rejects.toBe(driverError)
  expect(driverError.result).toBe(partialResult)
  expect(updateManySpy).toHaveBeenCalledTimes(1)
})

it("preserves a partial result when an ordered multi-update hits a unique key", async () => {
  const definition = api.collection("partial_update_failure", {
    id: api.objectId("_id"),
    token: api.string(),
  })
  const native = first.collection("partial_update_failure")
  await native.createIndex({ token: 1 }, { unique: true })
  const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  await native.insertMany(ids.map((_id, index) => ({ _id, token: `token-${index}` })))
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  await expect(bound.updateMany({}, { $set: { token: "same-token" } })).rejects.toMatchObject({
    code: 11000,
  })
  const rows = await native.find({}).toArray()
  expect(rows.filter((row) => row.token === "same-token")).toHaveLength(1)
  expect(rows.filter((row) => row.token !== "same-token")).toHaveLength(2)
})
