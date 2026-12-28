import { cursorFor } from "../../helpers/driver.ts"
import { it, expect, vi } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase, validationError } from "../../helpers/database.ts"

const { client, first } = useDatabase()

it("regroups scalar keys and validates sum and count accumulators", async () => {
  const definition = api.collection("group_key_accumulator_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id").optional(),
    reference: api.objectId("reference_id"),
    status: api.oneOf(["open", "paid"]),
    amount: api.number().nullable().optional(),
    tags: api.array(api.string()),
    shipping: api
      .object("shipping_address", { postalCode: api.string("postal_code").nullable() })
      .nullable()
      .optional(),
  })
  const native = first.collection("group_key_accumulator_orders")
  const sharedReference = new api.ObjectId()
  await native.insertMany([
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      reference_id: sharedReference,
      status: "paid",
      amount: 65,
      shipping_address: { postal_code: "10558" },
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      reference_id: sharedReference,
      status: "paid",
      amount: "45",
      shipping_address: { postal_code: null },
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c2",
      reference_id: sharedReference,
      status: "open",
      shipping_address: null,
    },
    { _id: new api.ObjectId(), reference_id: sharedReference, status: "open", amount: null },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  try {
    const byCustomer = await bound
      .aggregate()
      .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
      .toArray()
    expect(byCustomer).toHaveLength(3)
    expect(byCustomer).toEqual(
      expect.arrayContaining([
        { _id: "c1", total: 65, count: 2 },
        { _id: "c2", total: 0, count: 1 },
        { _id: null, total: 0, count: 1 },
      ]),
    )
    expect(
      await bound
        .aggregate()
        .group({ _id: "$reference", rows: { $count: {} } })
        .toArray(),
    ).toStrictEqual([{ _id: sharedReference, rows: 4 }])
    const byStatus = await bound
      .aggregate()
      .group({ _id: "$status", rows: { $count: {} } })
      .toArray()
    expect(byStatus).toEqual(
      expect.arrayContaining([
        { _id: "open", rows: 2 },
        { _id: "paid", rows: 2 },
      ]),
    )
    const keysOnly = await bound.aggregate().group({ _id: "$customerId" }).toArray()
    expect(keysOnly).toHaveLength(3)
    expect(keysOnly).toEqual(expect.arrayContaining([{ _id: "c1" }, { _id: "c2" }, { _id: null }]))

    const oneGroup = await bound
      .aggregate()
      .group({ _id: null, sum: { $sum: "$amount" }, customers: { $count: {} } })
      .toArray()
    expect(oneGroup).toStrictEqual([{ _id: null, sum: 65, customers: 4 }])
    const regrouped = await bound
      .aggregate()
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .group({ _id: "$_id", total: { $sum: "$total" }, customers: { $count: {} } })
      .toArray()
    expect(regrouped).toHaveLength(3)
    expect(regrouped).toEqual(
      expect.arrayContaining([
        { _id: "c1", total: 65, customers: 1 },
        { _id: "c2", total: 0, customers: 1 },
        { _id: null, total: 0, customers: 1 },
      ]),
    )
    expect(
      await bound
        .aggregate()
        .match({ amount: { $gte: 500 } })
        .group({ _id: null })
        .toArray(),
    ).toStrictEqual([])
    expect(
      await bound
        .aggregate()
        .match({ id: { $exists: false } })
        .group({ _id: null })
        .toArray(),
    ).toStrictEqual([])

    const postalCodes = await bound
      .aggregate()
      .group({ _id: "$shipping.postalCode", rows: { $count: {} } })
      .toArray()
    expect(postalCodes).toHaveLength(2)
    expect(postalCodes).toEqual(
      expect.arrayContaining([
        { _id: "10558", rows: 1 },
        { _id: null, rows: 3 },
      ]),
    )
  } finally {
    await native.drop()
  }
})

it("groups by mapped named scalar components", async () => {
  const name = `named_group_keys_${new api.ObjectId().toHexString()}`
  const definition = api.collection(name, {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]),
    placedAt: api.date("placed_at"),
  })
  const native = first.collection(name)
  const orders = [
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      amount: 65,
      status: "paid",
      placed_at: new Date("2026-01-01T00:00:00.000Z"),
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      amount: 45,
      status: "paid",
      placed_at: new Date("2026-01-02T00:00:00.000Z"),
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      amount: 10,
      status: "open",
      placed_at: new Date("2026-01-03T00:00:00.000Z"),
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c2",
      amount: 65,
      status: "paid",
      placed_at: new Date("2026-01-04T00:00:00.000Z"),
    },
  ]
  await native.insertMany(orders)
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  try {
    const grouped = bound.aggregate().group({
      _id: { customer: "$customerId", state: "$status" },
      total: { $sum: "$amount" },
      orders: { $count: {} },
    })
    const rows = (await grouped.toArray()).sort((a, b) =>
      `${a._id.customer}:${a._id.state}`.localeCompare(`${b._id.customer}:${b._id.state}`),
    )
    expect(rows).toStrictEqual([
      { _id: { customer: "c1", state: "open" }, total: 10, orders: 1 },
      { _id: { customer: "c1", state: "paid" }, total: 110, orders: 2 },
      { _id: { customer: "c2", state: "paid" }, total: 65, orders: 1 },
    ])
    expect(
      await native
        .aggregate([
          {
            $group: {
              _id: { customer: "$customer_id", state: "$status" },
              total: { $sum: "$amount" },
              orders: { $sum: 1 },
            },
          },
          { $sort: { "_id.customer": 1, "_id.state": 1 } },
        ])
        .toArray(),
    ).toStrictEqual([
      { _id: { customer: "c1", state: "open" }, total: 10, orders: 1 },
      { _id: { customer: "c1", state: "paid" }, total: 110, orders: 2 },
      { _id: { customer: "c2", state: "paid" }, total: 65, orders: 1 },
    ])
    const projectedPaid = grouped
      .match({ "_id.state": "paid" })
      .sort({ "_id.customer": 1 })
      .project({ _id: 0, customerId: "$_id.customer", total: 1 })
    expect(await projectedPaid.toArray()).toStrictEqual([
      { customerId: "c1", total: 110 },
      { customerId: "c2", total: 65 },
    ])
    expect(
      await grouped
        .project({ _id: 0, key: "$_id" })
        .match({ "key.state": "paid" })
        .sort({ "key.customer": 1 })
        .toArray(),
    ).toStrictEqual([
      { key: { customer: "c1", state: "paid" } },
      { key: { customer: "c2", state: "paid" } },
    ])
    expect(
      await grouped
        .group({ _id: "$_id.state", total: { $sum: "$total" } })
        .sort({ _id: 1 })
        .toArray(),
    ).toStrictEqual([
      { _id: "open", total: 10 },
      { _id: "paid", total: 175 },
    ])
    // @ts-expect-error invalid field or value after grouping
    expect(() => grouped.sort({ _id: 1 })).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid field or value after grouping
    expect(() => grouped.match({ "_id.customer_id": "c1" })).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid field or value after grouping
    expect(() => grouped.match({ "_id.state": "pending" })).toThrow(api.MongoShapeValidationError)
    const iteratedProjected = []
    for await (const row of projectedPaid) iteratedProjected.push(row)
    expect(iteratedProjected).toStrictEqual([
      { customerId: "c1", total: 110 },
      { customerId: "c2", total: 65 },
    ])
    expect(
      await native
        .aggregate([
          {
            $group: {
              _id: { customer: "$customer_id", state: "$status" },
              total: { $sum: "$amount" },
            },
          },
        ])
        .toArray(),
    ).toHaveLength(3)
    const bsonRows = await bound
      .aggregate()
      .group({ _id: { key: "$id", when: "$placedAt" }, orders: { $count: {} } })
      .toArray()
    expect(bsonRows).toHaveLength(4)
    for (const order of orders) {
      expect(bsonRows).toContainEqual({
        _id: { key: order._id, when: order.placed_at },
        orders: 1,
      })
    }
    expect(bsonRows.every((row) => row._id.key instanceof api.ObjectId)).toBe(true)
    expect(bsonRows.every((row) => row._id.when instanceof Date)).toBe(true)
    expect(
      (
        await bound
          .aggregate()
          .group({ _id: { customer: "$customerId" }, orders: { $count: {} } })
          .toArray()
      ).sort((a, b) => a._id.customer.localeCompare(b._id.customer)),
    ).toStrictEqual([
      { _id: { customer: "c1" }, orders: 3 },
      { _id: { customer: "c2" }, orders: 1 },
    ])
    expect(
      (
        await bound
          .aggregate()
          .group({
            _id: { customer: "$customerId" },
            customer: { $sum: "$amount" },
          })
          .toArray()
      ).sort((a, b) => a._id.customer.localeCompare(b._id.customer)),
    ).toStrictEqual([
      { _id: { customer: "c1" }, customer: 120 },
      { _id: { customer: "c2" }, customer: 65 },
    ])
    const prototypeRows = await bound
      .aggregate()
      .group({ _id: { ["__proto__"]: "$customerId" }, orders: { $count: {} } })
      .toArray()
    expect(prototypeRows.every((row) => Object.hasOwn(row._id, "__proto__"))).toBe(true)
    expect(
      await bound
        .aggregate()
        .match({ amount: { $gt: 1000 } })
        .group({ _id: { customer: "$customerId", state: "$status" }, orders: { $count: {} } })
        .toArray(),
    ).toStrictEqual([])
    const session = client.startSession()
    const aggregateBoundary = vi.spyOn(api.Collection.prototype, "aggregate")
    try {
      await bound
        .aggregate({ session })
        .group({ _id: { customer: "$customerId", state: "$status" }, total: { $sum: "$amount" } })
        .toArray()
      expect(aggregateBoundary.mock.calls.at(-1)?.[1]?.session).toBe(session)
    } finally {
      await session.endSession()
    }

    await native.insertOne({
      _id: new api.ObjectId(),
      amount: 5,
      status: "open",
      placed_at: new Date("2026-01-05T00:00:00.000Z"),
    })
    const retainedComponentError = await validationError(
      bound
        .aggregate()
        .group({ _id: { customer: "$customerId", state: "$status" }, total: { $sum: "$amount" } })
        .toArray(),
    )
    expect(retainedComponentError).toMatchObject({
      operation: "aggregate",
      phase: "result",
      path: "_id.customer",
      reason: "missingField",
    })
    const droppedComponentTotals = await bound
      .aggregate()
      .group({ _id: { state: "$status" }, total: { $sum: "$amount" } })
      .sort({ "_id.state": 1 })
      .toArray()
    const independentTotals = await native
      .aggregate([
        { $group: { _id: { state: "$status" }, total: { $sum: "$amount" } } },
        { $sort: { "_id.state": 1 } },
      ])
      .toArray()
    expect(droppedComponentTotals).toStrictEqual([
      { _id: { state: "open" }, total: 15 },
      { _id: { state: "paid" }, total: 175 },
    ])
    expect(droppedComponentTotals).toStrictEqual(independentTotals)
    await expect(
      (async () => {
        for await (const _row of bound
          .aggregate()
          .group({ _id: { customer: "$customerId" }, orders: { $count: {} } })) {
          // consume every row
        }
      })(),
    ).rejects.toMatchObject({ path: "_id.customer", phase: "result" })
  } finally {
    await native.drop()
  }
})

it("rejects malformed group keys and accumulators before the driver call", async () => {
  const definition = api.collection("invalid_group_inputs", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.string(),
    tags: api.array(api.string()),
    shipping: api.object({ postalCode: api.string("postal_code") }),
  })
  const native = first.collection("invalid_group_inputs")
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const aggregateBoundary = vi.spyOn(api.Collection.prototype, "aggregate")
  try {
    aggregateBoundary.mockImplementationOnce(() => cursorFor({ _id: "not-null" }))
    const invalidLiteralNull = await validationError(
      bound.aggregate().group({ _id: null }).toArray(),
    )
    expect(invalidLiteralNull).toMatchObject({
      operation: "aggregate",
      phase: "result",
      path: "_id",
      expected: "oneOf",
      actual: "string",
    })
    const callsBeforeInvalid = aggregateBoundary.mock.calls.length
    // @ts-expect-error invalid group key or accumulator
    expect(() => bound.aggregate().group({ _id: "$shipping", rows: { $count: {} } })).toThrow(
      api.MongoShapeValidationError,
    )
    // @ts-expect-error invalid group key or accumulator
    expect(() => bound.aggregate().group({ _id: "$tags", rows: { $count: {} } })).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() =>
      // @ts-expect-error invalid group key or accumulator
      bound.aggregate().group({ _id: { $literal: "c1" }, rows: { $count: {} } }),
    ).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid group key or accumulator
    expect(() => bound.aggregate().group({ _id: {} })).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid group key or accumulator
      bound.aggregate().group({ _id: { customer: { $toLower: "$customerId" } } }),
    ).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid group key or accumulator
    expect(() => bound.aggregate().group({ _id: { customer: "$missing" } })).toThrow(
      api.MongoShapeValidationError,
    )
    // @ts-expect-error invalid group key or accumulator
    expect(() => bound.aggregate().group({ _id: { _id: "$customerId" } })).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() =>
      // @ts-expect-error invalid group key or accumulator
      bound.aggregate().group({
        _id: Object.defineProperty({}, "customer", {
          get() {
            throw new Error("must not run")
          },
        }),
      }),
    ).toThrow(api.MongoShapeValidationError)
    const symbolKey = { customer: "$customerId", [Symbol("hidden")]: "$status" }
    // @ts-expect-error invalid group key or accumulator
    expect(() => bound.aggregate().group({ _id: symbolKey })).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid group key or accumulator
      bound.aggregate().group({ _id: "$customerId", rows: { $count: { extra: true } } }),
    ).toThrow(api.MongoShapeValidationError)
    for (const accumulator of [null, [], 5, "count"]) {
      // @ts-expect-error invalid group key or accumulator
      expect(() => bound.aggregate().group({ _id: "$customerId", rows: accumulator })).toThrow(
        api.MongoShapeValidationError,
      )
    }
    expect(() =>
      // @ts-expect-error invalid group key or accumulator
      bound.aggregate().group({ _id: "$customerId", rows: { $average: "$amount" } }),
    ).toThrow(
      expect.objectContaining({
        reason: "invalidAccumulator",
        expected: "$min, $max, $avg, $sum or $count",
      }),
    )
    for (const count of [null, [], 5, "count", { extra: true }]) {
      expect(() =>
        // @ts-expect-error invalid group key or accumulator
        bound.aggregate().group({ _id: "$customerId", rows: { $count: count } }),
      ).toThrow(api.MongoShapeValidationError)
    }
    for (const alias of ["$bad", "a.b"]) {
      expect(() =>
        // @ts-expect-error invalid group key or accumulator
        bound.aggregate().group({ _id: "$customerId", [alias]: { $count: {} } }),
      ).toThrow(api.MongoShapeValidationError)
    }
    expect(() =>
      // @ts-expect-error invalid group key or accumulator
      bound.aggregate().group({ _id: "$customerId", rows: { $sum: "$status" } }),
    ).toThrow(api.MongoShapeValidationError)
    expect(aggregateBoundary).toHaveBeenCalledTimes(callsBeforeInvalid)

    const componentKey = { customer: "$customerId" } as const
    const captured = bound.aggregate().group({ _id: componentKey })
    Object.assign(componentKey, { customer: "$status" })
    aggregateBoundary.mockImplementationOnce(() => cursorFor(null))
    await expect(captured.toArray()).resolves.toStrictEqual([])
    expect(aggregateBoundary.mock.calls.at(-1)?.[0]).toStrictEqual([
      { $group: { _id: { customer: "$customer_id" } } },
    ])
  } finally {
    aggregateBoundary.mockRestore()
    await native.drop().catch(() => undefined)
  }
})
