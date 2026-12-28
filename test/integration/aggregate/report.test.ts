import type { AggregationCursor, Collection } from "mongodb"
import { it, expect, vi } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase, validationError } from "../../helpers/database.ts"

const { client, first } = useDatabase()

it("builds a reusable paid-order report with mapped fields and validated rows", async () => {
  const definition = api.collection("paid_order_reports", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]),
  })
  const native = first.collection("paid_order_reports")
  await native.insertMany([
    { _id: new api.ObjectId(), customer_id: "c1", amount: 65, status: "paid" },
    { _id: new api.ObjectId(), customer_id: "c1", amount: 45, status: "paid" },
    { _id: new api.ObjectId(), customer_id: "c2", amount: 65, status: "paid" },
    { _id: new api.ObjectId(), customer_id: "c2", amount: 45, status: "open" },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const session = client.startSession()
  const cursors: {
    cursor: AggregationCursor
    close: ReturnType<typeof vi.spyOn>
  }[] = []
  const driverAggregate = api.Collection.prototype.aggregate
  const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
  aggregate.mockImplementation(function (this: Collection, ...args) {
    const cursor = driverAggregate.apply(this, args)
    cursors.push({ cursor, close: vi.spyOn(cursor, "close") })
    return cursor
  })
  try {
    const byStatus = { status: "paid" } as const
    const grouping = { _id: "$customerId", total: { $sum: "$amount" } } as const
    const totals = bound.aggregate({ session }).match(byStatus).group(grouping)
    Object.assign(byStatus, { status: "open" })
    Object.assign(grouping.total, { $sum: "$status" })
    const qualifying = totals.match({ total: { $gte: 100 } })
    expect(aggregate).not.toHaveBeenCalled()

    await expect(qualifying.toArray()).resolves.toStrictEqual([{ _id: "c1", total: 110 }])
    await expect(
      totals.project({ _id: 0, customerId: "$_id", total: 1 }).toArray(),
    ).resolves.toEqual(
      expect.arrayContaining([
        { customerId: "c1", total: 110 },
        { customerId: "c2", total: 65 },
      ]),
    )
    const sourceTotals = await totals.toArray()
    expect(sourceTotals).toHaveLength(2)
    expect(sourceTotals).toEqual(
      expect.arrayContaining([
        { _id: "c1", total: 110 },
        { _id: "c2", total: 65 },
      ]),
    )
    const asyncRows: typeof sourceTotals = []
    for await (const row of qualifying) asyncRows.push(row)
    expect(asyncRows).toStrictEqual([{ _id: "c1", total: 110 }])
    expect(await totals.toArray()).toHaveLength(2)
    expect(
      await bound
        .aggregate()
        .match({ status: "paid" })
        .group({
          _id: "$customerId",
          total: { $sum: "$amount" },
        })
        .match({ total: { $gte: 100 } })
        .toArray(),
    ).toStrictEqual([{ _id: "c1", total: 110 }])
    expect(aggregate).toHaveBeenCalledTimes(6)
    expect(aggregate.mock.calls.slice(0, 4).every((call) => call[1]?.session === session)).toBe(
      true,
    )
    expect(aggregate.mock.calls[5]![1]?.session).toBeUndefined()
    expect(aggregate.mock.calls[0]![0]).toStrictEqual([
      { $match: { status: "paid" } },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
      { $match: { total: { $gte: 100 } } },
    ])
    expect(aggregate.mock.calls[3]![0]).toStrictEqual(aggregate.mock.calls[0]![0])
    expect(cursors.slice(0, 6).every(({ close }) => close.mock.calls.length > 0)).toBe(true)

    for await (const _row of qualifying) break
    expect(cursors[6]!.close).toHaveBeenCalledOnce()

    await expect(
      qualifying.group({ _id: null, sum: { $sum: "$total" }, customers: { $count: {} } }).toArray(),
    ).resolves.toStrictEqual([{ _id: null, sum: 110, customers: 1 }])
    await expect(
      totals
        .match({ total: { $gte: 1000 } })
        .group({ _id: null, sum: { $sum: "$total" }, customers: { $count: {} } })
        .toArray(),
    ).resolves.toStrictEqual([])

    aggregate.mockClear()
    const savedMatch = { status: "paid" } as const
    const savedGroup = {
      _id: "$customerId",
      total: { $sum: "$amount" },
      count: { $count: {} },
    } as const
    const savedPipeline = bound
      .aggregate()
      .match(savedMatch)
      .sort({ amount: -1 })
      .skip(0)
      .limit(10)
      .group(savedGroup)
      .sort({ _id: 1 })
      .project({ _id: 0, customerId: "$_id", total: 1, count: 1 })
    Object.assign(savedMatch, { status: "open" })
    Object.assign(savedGroup.total, { $sum: "$status" })
    const savedRows = await savedPipeline.toArray()
    expect(savedRows).toStrictEqual([
      { customerId: "c1", total: 110, count: 2 },
      { customerId: "c2", total: 65, count: 1 },
    ])
    const factoryPipeline = () =>
      bound
        .aggregate()
        .match({ status: "paid" })
        .sort({ amount: -1 })
        .skip(0)
        .limit(10)
        .group({
          _id: "$customerId",
          total: { $sum: "$amount" },
          count: { $count: {} },
        })
        .sort({ _id: 1 })
        .project({ _id: 0, customerId: "$_id", total: 1, count: 1 })
    const factoryRows = []
    for await (const row of factoryPipeline()) factoryRows.push(row)
    expect(factoryRows).toStrictEqual(savedRows)
    const expectedStages = [
      { $match: { status: "paid" } },
      { $sort: new Map([["amount", -1]]) },
      { $skip: 0 },
      { $limit: 10 },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" }, count: { $count: {} } } },
      { $sort: new Map([["_id", 1]]) },
      { $project: { _id: 0, customerId: "$_id", total: 1, count: 1 } },
    ]
    expect(aggregate.mock.calls.map(([stages]) => stages)).toStrictEqual([
      expectedStages,
      expectedStages,
    ])

    const malformedNative = first.collection("paid_order_aggregate_legacy")
    await malformedNative.insertMany([
      { _id: new api.ObjectId(), customer_id: "c3", amount: 65, status: "paid" },
      { _id: new api.ObjectId(), customer_id: "c3", amount: "45", status: "paid" },
      { _id: new api.ObjectId(), amount: 30, status: "paid" },
    ])
    const malformedBound = api.mongoshape(first, {
      schema: {
        orders: api.collection("paid_order_aggregate_legacy", {
          id: api.objectId("_id"),
          customerId: api.string("customer_id"),
          amount: api.number(),
          status: api.oneOf(["open", "paid"]),
        }),
      },
    }).orders
    const invalidKey = await validationError(
      malformedBound
        .aggregate()
        .match({ amount: 30, customerId: { $exists: false } })
        .group({ _id: "$customerId", total: { $sum: "$amount" } })
        .toArray(),
    )
    expect(invalidKey).toMatchObject({
      operation: "aggregate",
      phase: "result",
      path: "_id",
      reason: "typeMismatch",
      expected: "string",
      actual: "null",
    })
    expect(cursors.at(-1)!.close).toHaveBeenCalledOnce()

    const beforeInvalid = aggregate.mock.calls.length
    // @ts-expect-error invalid pipeline stage or arguments
    expect(() => bound.aggregate({ limit: 1 })).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid pipeline stage or arguments
    expect(() => bound.aggregate({ session }, { session })).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid pipeline stage or arguments
      bound.aggregate().group({ _id: "$customerId", total: { $sum: "$status" } }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid pipeline stage or arguments
      bound.aggregate().group({
        _id: "$customerId",
        total: {
          get $sum() {
            throw new Error("must not run")
          },
        },
      }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid pipeline stage or arguments
      bound.aggregate().group({ _id: "$notAField", total: { $sum: "$amount" } }),
    ).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid pipeline stage or arguments
    expect(() => totals.match({ status: "paid" })).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid pipeline stage or arguments
    expect(() => totals.match({ total: { $gte: 100 } }, "extra")).toThrow(
      api.MongoShapeValidationError,
    )
    // @ts-expect-error invalid pipeline stage or arguments
    expect(() => totals.group({ _id: "$customerId", sum: { $sum: "$amount" } }, "extra")).toThrow(
      api.MongoShapeValidationError,
    )
    expect(aggregate).toHaveBeenCalledTimes(beforeInvalid)

    const driverFailure = new Error("aggregate cursor failed")
    const failingCursor = driverAggregate.call(native, [])
    const close = vi.spyOn(failingCursor, "close")
    vi.spyOn(failingCursor, "next").mockRejectedValueOnce(driverFailure)
    aggregate.mockImplementationOnce(() => failingCursor)
    await expect(bound.aggregate().toArray()).rejects.toBe(driverFailure)
    expect(close).toHaveBeenCalledOnce()

    const prototypeAliasRows = await bound
      .aggregate()
      .match({ status: "paid" })
      .group({ _id: "$customerId", ["__proto__"]: { $sum: "$amount" } })
      .toArray()
    expect(prototypeAliasRows).toHaveLength(2)
    expect(prototypeAliasRows.every((row) => Object.hasOwn(row, "__proto__"))).toBe(true)
    expect(prototypeAliasRows.map(({ _id, __proto__: sum }) => [_id, sum]).sort()).toStrictEqual([
      ["c1", 110],
      ["c2", 65],
    ])

    const emptyDefinition = api.collection("empty_pipeline_reports", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
    })
    const emptyNative = first.collection("empty_pipeline_reports")
    const emptyId = new api.ObjectId()
    await emptyNative.insertOne({ _id: emptyId, customer_id: "c9", amount: 25 })
    const emptyBound = api.mongoshape(first, { schema: { orders: emptyDefinition } }).orders
    expect(await emptyBound.aggregate().toArray()).toStrictEqual([
      { id: emptyId, customerId: "c9", amount: 25 },
    ])
  } finally {
    await session.endSession()
    await native.drop()
    await first
      .collection("paid_order_aggregate_legacy")
      .drop()
      .catch(() => undefined)
    await first
      .collection("empty_pipeline_reports")
      .drop()
      .catch(() => undefined)
  }
})
