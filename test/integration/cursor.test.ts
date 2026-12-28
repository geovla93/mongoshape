import type { Collection, FindCursor, Long, Sort } from "mongodb"
import { findCursor } from "../helpers/driver.ts"
import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { client, first, commands } = useDatabase()

function observeFindCursors(sort?: Sort) {
  const cursors: { cursor: FindCursor; close: ReturnType<typeof vi.spyOn> }[] = []
  const find = api.Collection.prototype.find
  const spy = vi.spyOn(api.Collection.prototype, "find").mockImplementation(function (
    this: Collection,
    ...args
  ) {
    const cursor = find.apply(this, args)
    if (sort) cursor.sort(sort)
    cursors.push({ cursor, close: vi.spyOn(cursor, "close") })
    return cursor
  })
  return { spy, cursors }
}

it("captures a find selection and opens a fresh session cursor for each consumption", async () => {
  const definition = api.collection("lazy_find_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    placedAt: api.date("placed_at"),
  })
  const bound = api.mongoshape(first, { schema: { lazyFindOrders: definition } }).lazyFindOrders
  const native = first.collection("lazy_find_orders")
  const placedAt = new Date("2026-02-01T00:00:00Z")
  await native.insertMany([
    { _id: new api.ObjectId(), customer_id: "c1", amount: 10, placed_at: placedAt },
    { _id: new api.ObjectId(), customer_id: "c2", amount: 20, placed_at: placedAt },
  ])
  const filter = { customerId: "c1", placedAt }
  const session = client.startSession()
  const { spy: observedFind, cursors } = observeFindCursors()
  try {
    // @ts-expect-error customerId must be a string
    expect(() => bound.find({ customerId: 42 })).toThrow(api.MongoShapeValidationError)
    expect(observedFind).not.toHaveBeenCalled()
    const query = bound.find(filter, { session })
    expect(observedFind).not.toHaveBeenCalled()
    filter.customerId = "c2"
    placedAt.setTime(Date.parse("2026-02-02T00:00:00Z"))
    await native.insertOne({
      _id: new api.ObjectId(),
      customer_id: "c1",
      amount: 30,
      placed_at: new Date("2026-02-01T00:00:00Z"),
    })

    const rows = await query.toArray()
    expect(rows.map((row) => row.amount).sort((a, b) => a - b)).toEqual([10, 30])
    expect(cursors).toHaveLength(1)
    expect(cursors[0]!.close).toHaveBeenCalledTimes(1)
    expect(observedFind.mock.calls[0]![1]!.session).toBe(session)
    const firstCommand = commands.find(
      (event) => event.commandName === "find" && event.command.find === "lazy_find_orders",
    )!.command
    expect(firstCommand.filter).toEqual({
      customer_id: "c1",
      placed_at: new Date("2026-02-01T00:00:00Z"),
    })
    expect(firstCommand.lsid).toEqual(session.id)

    session.startTransaction()
    await native.insertOne(
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        amount: 40,
        placed_at: new Date("2026-02-01T00:00:00Z"),
      },
      { session },
    )
    expect((await query.toArray()).map((row) => row.amount).sort((a, b) => a - b)).toEqual([
      10, 30, 40,
    ])
    await session.commitTransaction()

    let yielded = 0
    for await (const row of query) {
      expect(row.customerId).toBe("c1")
      yielded++
      break
    }
    expect(yielded).toBe(1)
    expect(cursors).toHaveLength(3)
    expect(new Set(cursors.map(({ cursor }) => cursor)).size).toBe(3)
    for (const [, options] of observedFind.mock.calls) expect(options!.session).toBe(session)
    expect(cursors.every(({ close }) => close.mock.calls.length === 1)).toBe(true)
    const finds = commands.filter(
      (event) => event.commandName === "find" && event.command.find === "lazy_find_orders",
    )
    expect(finds).toHaveLength(3)
    expect(finds.map((event) => event.command.lsid)).toEqual([session.id, session.id, session.id])
    expect(finds[0]!.command).not.toHaveProperty("txnNumber")
    expect(finds[1]!.command).toMatchObject({ autocommit: false })
    expect(finds[2]!.command).not.toHaveProperty("txnNumber")
  } finally {
    await session.endSession()
  }
})

it("supports unfiltered and empty-filter finds and closes on exhaustion", async () => {
  const definition = api.collection("lazy_find_empty", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
  })
  const bound = api.mongoshape(first, { schema: { lazyFindEmpty: definition } }).lazyFindEmpty
  const { spy: findSpy, cursors } = observeFindCursors()
  const emptySession = client.startSession()
  const commandStart = commands.length
  try {
    const noRows = await bound.find().toArray()
    expect(noRows).toEqual([])
    let iterations = 0
    for await (const _row of bound.find({}, { session: emptySession })) iterations++
    expect(iterations).toBe(0)
    const emptyCommands = commands
      .slice(commandStart)
      .filter((event) => event.commandName === "find" && event.command.find === "lazy_find_empty")
    expect(emptyCommands).toHaveLength(2)
    expect(emptyCommands[1]!.command.lsid).toEqual(emptySession.id)
    expect(findSpy.mock.calls[0]![1]!.session).toBeUndefined()
    expect(findSpy.mock.calls[1]![1]!.session).toBe(emptySession)
  } finally {
    await emptySession.endSession()
  }
  expect(findSpy).toHaveBeenCalledTimes(2)
  expect(findSpy.mock.calls.map(([filter]) => filter)).toEqual([{}, {}])
  expect(cursors).toHaveLength(2)
  expect(new Set(cursors.map(({ cursor }) => cursor)).size).toBe(2)
  expect(cursors.every(({ close }) => close.mock.calls.length === 1)).toBe(true)
})

it("closes an early find when unread batches remain", async () => {
  const batchDefinition = api.collection("lazy_find_batches", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
  })
  const batchBound = api.mongoshape(first, {
    schema: { lazyFindBatches: batchDefinition },
  }).lazyFindBatches
  const { cursors } = observeFindCursors()
  await first.collection("lazy_find_batches").insertMany(
    Array.from({ length: 150 }, (_, index) => ({
      _id: new api.ObjectId(),
      customer_id: `c${index}`,
      amount: index,
    })),
  )
  const killStart = commands.length
  for await (const _row of batchBound.find()) break
  expect(
    commands
      .slice(killStart)
      .some(
        (event) =>
          event.commandName === "killCursors" &&
          event.command.cursors?.some((cursorId: Long) => !cursorId.isZero()),
      ),
  ).toBe(true)
  expect(cursors).toHaveLength(1)
  expect(cursors[0]!.close).toHaveBeenCalledTimes(1)
})

it("closes an early aggregate when unread batches remain", async () => {
  const name = "lazy_aggregate_batches"
  const definition = api.collection(name, {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
  })
  await first.collection(name).insertMany(
    Array.from({ length: 150 }, (_, index) => ({
      _id: new api.ObjectId(),
      customer_id: `c${String(index).padStart(3, "0")}`,
      amount: 1,
    })),
  )
  const session = client.startSession()
  const aggregate = api
    .mongoshape(first, { schema: { values: definition } })
    .values.aggregate({ session })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
    .sort({ _id: 1 })
  const commandStart = commands.length
  try {
    let firstCustomer
    for await (const row of aggregate) {
      firstCustomer = row._id
      break
    }
    expect(firstCustomer).toBe("c000")
    const observed = commands.slice(commandStart)
    const aggregateCommand = observed.find(
      (event) => event.commandName === "aggregate" && event.command.aggregate === name,
    )
    expect(aggregateCommand?.command.lsid).toEqual(session.id)
    expect(
      observed.some(
        (event) =>
          event.commandName === "killCursors" &&
          event.command.killCursors === name &&
          event.command.cursors?.some((cursorId: Long) => !cursorId.isZero()),
      ),
    ).toBe(true)
  } finally {
    await session.endSession()
  }
})

it("preserves primary driver errors and surfaces standalone close errors", async () => {
  const definition = api.collection("lazy_find_failures", {
    id: api.objectId("_id"),
    amount: api.number(),
  })
  const bound = api.mongoshape(first, {
    schema: { lazyFindFailures: definition },
  }).lazyFindFailures
  const { spy: findSpy } = observeFindCursors()
  const driverError = new Error("driver cursor failure")
  const close = vi.fn(async () => {})
  findSpy.mockImplementationOnce(() =>
    findCursor({
      next: async () => {
        throw driverError
      },
      close,
    }),
  )
  await expect(bound.find().toArray()).rejects.toBe(driverError)
  expect(close).toHaveBeenCalledTimes(1)

  const closeError = new Error("cursor close failure")
  findSpy.mockImplementationOnce(() =>
    findCursor({
      next: async () => null,
      close: async () => {
        throw closeError
      },
    }),
  )
  await expect(bound.find().toArray()).rejects.toBe(closeError)

  const primaryError = new Error("primary driver failure")
  findSpy.mockImplementationOnce(() =>
    findCursor({
      next: async () => {
        throw primaryError
      },
      close: async () => {
        throw closeError
      },
    }),
  )
  await expect(bound.find().toArray()).rejects.toBe(primaryError)

  const injectedValidationError = new api.MongoShapeValidationError({
    operation: "consumer",
    phase: "result",
    path: "amount",
    reason: "injected",
    expected: "number",
    actual: "string",
  })
  findSpy.mockImplementationOnce(() =>
    findCursor({
      next: async () => ({ _id: new api.ObjectId(), amount: 12 }),
      close: async () => {},
    }),
  )
  const iterator = bound.find()[Symbol.asyncIterator]()
  expect((await iterator.next()).value.amount).toBe(12)
  await expect(iterator.throw!(injectedValidationError)).rejects.toBe(injectedValidationError)
  expect(injectedValidationError).not.toHaveProperty("rowIndex")
})

it("reports the same mapped third-row failure in array and async consumption", async () => {
  const definition = api.collection("lazy_find_mapped", {
    id: api.objectId("_id"),
    amount: api.number("total_amount"),
  })
  const bound = api.mongoshape(first, { schema: { lazyFindMapped: definition } }).lazyFindMapped
  const native = first.collection("lazy_find_mapped")
  await native.insertMany([
    { _id: new api.ObjectId("000000000000000000000001"), total_amount: 10 },
    { _id: new api.ObjectId("000000000000000000000002"), total_amount: 20 },
    { _id: new api.ObjectId("000000000000000000000003"), total_amount: "private-value" },
  ])
  const { cursors: orderedCursors } = observeFindCursors({ _id: 1 })
  const arrayError = await validationError(bound.find().toArray())
  expect(arrayError).toBeInstanceOf(api.MongoShapeValidationError)
  expect(arrayError).toMatchObject({
    operation: "find",
    phase: "result",
    rowIndex: 2,
    path: "amount",
    storedPath: "total_amount",
    reason: "typeMismatch",
    expected: "number",
    actual: "string",
  })
  expect(arrayError.message).not.toContain("private-value")
  expect(JSON.stringify(arrayError)).not.toContain("private-value")
  expect(orderedCursors[0]!.close).toHaveBeenCalledTimes(1)
  const delivered = []
  let iterationError
  try {
    for await (const row of bound.find()) delivered.push(row.amount)
  } catch (error) {
    iterationError = error
  }
  expect(delivered).toEqual([10, 20])
  expect(iterationError).toBeInstanceOf(api.MongoShapeValidationError)
  expect(iterationError).toMatchObject({
    operation: "find",
    phase: "result",
    rowIndex: 2,
    path: "amount",
    storedPath: "total_amount",
    reason: "typeMismatch",
    expected: "number",
    actual: "string",
  })
  expect((iterationError as Error).message).not.toContain("private-value")
  expect(JSON.stringify(iterationError)).not.toContain("private-value")
  expect(orderedCursors[1]!.close).toHaveBeenCalledTimes(1)
})
