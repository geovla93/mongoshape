import type { CommandStartedEvent, Document } from "mongodb"
import { it, expect, afterEach, vi } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase } from "../../helpers/database.ts"

const { client: shopClient, first: database } = useDatabase()

const orderAggregateCommands: CommandStartedEvent[] = []
shopClient.on("commandStarted", (event) => {
  if (event.commandName === "aggregate" && event.command.aggregate === "numeric_orders")
    orderAggregateCommands.push(event)
})
afterEach(async () => {
  await database.collection("numeric_orders").deleteMany({})
  orderAggregateCommands.length = 0
})

it("executes independent mapped facet branches in one parent aggregate", async () => {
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
    { _id: new api.ObjectId(), customer_id: "c2", status: "paid", amount: 65 },
    { _id: new api.ObjectId(), customer_id: "c2", status: "open", amount: 45 },
  ])
  const definition = api.collection("numeric_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.oneOf(["open", "paid"]),
    amount: api.number(),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }).optional(),
  })
  const bound = api.mongoshape(database, { schema: { orders: definition } }).orders
  const session = shopClient.startSession()
  let callbackCalls = 0
  const source = bound
    .aggregate({ session })
    .match({ status: "paid" })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
  const report = source.facet({
    leaders: (branch) => {
      callbackCalls += 1
      return branch
        .sort({ total: -1, _id: 1 })
        .limit(1)
        .project({ _id: 0, customerId: "$_id", total: 1 })
    },
    summary: (branch) => {
      callbackCalls += 1
      return branch.group({
        _id: null,
        customers: { $count: {} },
        revenue: { $sum: "$total" },
      })
    },
  })
  expect(callbackCalls).toBe(2)
  expect(orderAggregateCommands).toHaveLength(0)
  const result = await report.toArray()
  expect(result).toStrictEqual([
    {
      leaders: [{ customerId: "c1", total: 110 }],
      summary: [{ _id: null, customers: 2, revenue: 175 }],
    },
  ])
  expect(orderAggregateCommands).toHaveLength(1)
  expect(orderAggregateCommands[0]!.command.pipeline).toStrictEqual([
    { $match: { status: "paid" } },
    { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
    {
      $facet: {
        leaders: [
          {
            $sort: new Map([
              ["total", -1],
              ["_id", 1],
            ]),
          },
          { $limit: 1 },
          { $project: { _id: 0, customerId: "$_id", total: 1 } },
        ],
        summary: [
          { $group: { _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } } },
        ],
      },
    },
  ])
  expect(orderAggregateCommands[0]!.command.lsid).toStrictEqual(session.id)
  expect(callbackCalls).toBe(2)
  expect(await source.toArray()).toHaveLength(2)
  expect(orderAggregateCommands).toHaveLength(2)
  expect(await report.toArray()).toStrictEqual(result)
  expect(orderAggregateCommands).toHaveLength(3)
  expect(callbackCalls).toBe(2)
  const nativeFacet = await numericNative
    .aggregate([
      { $match: { status: "paid" } },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
      {
        $facet: {
          leaders: [
            { $sort: { total: -1, _id: 1 } },
            { $limit: 1 },
            { $project: { _id: 0, customerId: "$_id", total: 1 } },
          ],
          summary: [
            { $group: { _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } } },
          ],
        },
      },
    ])
    .toArray()
  const leaders = await numericNative
    .aggregate([
      { $match: { status: "paid" } },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
      { $sort: { total: -1, _id: 1 } },
      { $limit: 1 },
      { $project: { _id: 0, customerId: "$_id", total: 1 } },
    ])
    .toArray()
  const summary = await numericNative
    .aggregate([
      { $match: { status: "paid" } },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
      { $group: { _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } } },
    ])
    .toArray()
  expect(nativeFacet).toStrictEqual(result)
  expect(leaders).toStrictEqual(result[0]!.leaders)
  expect(summary).toStrictEqual(result[0]!.summary)
  const aggregateSpy = vi.spyOn(api.Collection.prototype, "aggregate")
  try {
    const iterator = report[Symbol.asyncIterator]()
    expect((await iterator.next()).done).toBe(false)
    const cursor = aggregateSpy.mock.results.at(-1)!.value
    const closeSpy = vi.spyOn(cursor, "close")
    await iterator.return!()
    expect(closeSpy).toHaveBeenCalledOnce()
  } finally {
    aggregateSpy.mockRestore()
  }
  const mappedBranch = await bound
    .aggregate({ session })
    .facet({ rows: (branch) => branch.project({ id: 0, customerId: 1, amount: 1 }) })
    .project({ rows: 1 })
    .toArray()
  const nativeMappedBranch = await numericNative
    .aggregate([
      { $facet: { rows: [{ $project: { _id: 0, customer_id: 1, amount: 1 } }] } },
      { $project: { rows: 1 } },
    ])
    .toArray()
  expect(mappedBranch).toStrictEqual(
    nativeMappedBranch.map(({ rows }) => ({
      rows: (rows as Document[]).map(({ customer_id, ...row }) => ({
        ...row,
        customerId: customer_id,
      })),
    })),
  )
  expect(mappedBranch[0]!.rows).toHaveLength(4)
  const nestedMapped = await bound
    .aggregate()
    .facet({
      matches: (branch) =>
        branch.match({ "shipping.postalCode": "10558" }).project({ id: 0, shipping: 1 }),
    })
    .toArray()
  expect(nestedMapped).toStrictEqual([{ matches: [{ shipping: { postalCode: "10558" } }] }])
  const nestedCommand = orderAggregateCommands.at(-1)!.command.pipeline
  expect(nestedCommand).toContainEqual({
    $facet: {
      matches: [
        { $match: { "shipping_address.postal_code": "10558" } },
        { $project: { _id: 0, shipping_address: 1 } },
      ],
    },
  })
  const emptyLeaderReport = await source
    .facet({
      leaders: (branch) => branch.match({ _id: "missing" }).limit(1),
      summary: (branch) =>
        branch.group({ _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } }),
    })
    .toArray()
  expect(emptyLeaderReport).toStrictEqual([
    {
      leaders: [],
      summary: [{ _id: null, customers: 2, revenue: 175 }],
    },
  ])
  const noInputReport = await bound
    .aggregate({ session })
    .match({ status: "open", amount: { $gt: 1000 } })
    .facet({
      leaders: (branch) => branch.limit(1),
      summary: (branch) => branch.group({ _id: null, customers: { $count: {} } }),
    })
    .toArray()
  expect(noInputReport).toStrictEqual([{ leaders: [], summary: [] }])
  await session.endSession()
})

it("rejects invalid facet records and stale callback builders before driver work", async () => {
  const bound = api.mongoshape(database, {
    schema: {
      orders: api.collection("numeric_orders", {
        id: api.objectId("_id"),
        customerId: api.string("customer_id"),
        status: api.oneOf(["open", "paid"]),
        amount: api.number(),
        shipping: api
          .object("shipping_address", { postalCode: api.string("postal_code") })
          .optional(),
      }),
    },
  }).orders
  const pipeline = bound.aggregate()
  type Branch = Parameters<Parameters<typeof pipeline.facet<{ rows: unknown }>>[0]["rows"]>[0]
  for (const name of ["", "_id", "$bad", "bad.name", "bad\0name"])
    // @ts-expect-error invalid facet callback or argument
    expect(() => bound.aggregate().facet({ [name]: (branch: Branch) => branch.limit(1) })).toThrow()
  expect(() => bound.aggregate().facet({})).toThrow()
  expect(() =>
    // @ts-expect-error facet takes exactly one argument
    bound.aggregate().facet({ visible: (branch: Branch) => branch.limit(1) }, {}),
  ).toThrow()
  const hidden = { visible: (branch: Branch) => branch.limit(1) }
  Object.defineProperty(hidden, "hidden", { value: (branch: Branch) => branch.limit(1) })
  expect(() => bound.aggregate().facet(hidden)).toThrow()
  const thrown = new Error("callback failure")
  expect(() =>
    bound.aggregate().facet({
      broken: () => {
        throw thrown
      },
    }),
  ).toThrow(thrown)
  let stale: ReturnType<Branch["limit"]>
  expect(() =>
    bound.aggregate().facet({
      first: (branch: Branch) => (stale = branch.match({ status: "paid" })),
      second: () => stale,
    }),
  ).toThrow(TypeError)
  // @ts-expect-error invalid facet callback or argument
  expect(() => bound.aggregate().facet({ first: (branch: Branch) => branch })).toThrow(TypeError)
  // @ts-expect-error invalid facet callback or argument
  expect(() => bound.aggregate().facet({ first: () => Promise.resolve({}) })).toThrow(TypeError)
  const prior = bound.aggregate().match({ status: "paid" })
  // @ts-expect-error invalid facet callback or argument
  expect(() => bound.aggregate().facet({ first: () => prior })).toThrow(TypeError)
  let mutationCalls = 0
  const callbacks = {
    first: (branch: Branch) => {
      mutationCalls += 1
      callbacks.second = () => {
        throw new Error("mutated callback ran")
      }
      return branch.limit(1)
    },
    second: (branch: Branch) => {
      mutationCalls += 1
      return branch.limit(1)
    },
  }
  bound.aggregate().facet(callbacks)
  expect(mutationCalls).toBe(2)
  await database.collection("numeric_orders").insertOne({
    _id: new api.ObjectId(),
    customer_id: "bad",
    status: "open",
    amount: "invalid",
  })
  await expect(
    bound
      .aggregate()
      .match({ status: "open" })
      .facet({
        leaders: (branch: Branch) => branch.project({ id: 0, customerId: 1, total: "$amount" }),
      })
      .toArray(),
  ).rejects.toMatchObject({
    operation: "aggregate",
    phase: "result",
    path: "leaders.0.total",
    rowIndex: 0,
  })
})
