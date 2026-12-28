import type { Document } from "mongodb"
import { wideSortFixture } from "../../helpers/wide-sort.ts"
import { it, expect, vi } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase } from "../../helpers/database.ts"

const { client, first, commands } = useDatabase()

const seedRankedBranches = async () => {
  const name = `ranked_branch_${new api.ObjectId().toHexString()}`
  const definition = api.collection(name, {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]),
  })
  await first.collection(name).insertMany([
    { _id: new api.ObjectId(), customer_id: "c1", amount: 65, status: "paid" },
    { _id: new api.ObjectId(), customer_id: "c1", amount: 45, status: "paid" },
    { _id: new api.ObjectId(), customer_id: "c2", amount: 65, status: "paid" },
    { _id: new api.ObjectId(), customer_id: "c2", amount: 45, status: "open" },
  ])
  const session = client.startSession()
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const totals = bound
    .aggregate({ session })
    .match({ status: "paid" })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
  return { name, session, bound, totals }
}

it("ranks totals and projects the leaderboard rows", async () => {
  const { name, session, totals } = await seedRankedBranches()
  const ranking = { total: -1, _id: 1 } as const
  const ranked = totals.sort(ranking).limit(10).project({ _id: 0, customerId: "$_id", total: 1 })
  Object.assign(ranking, { total: 1 })
  const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
  const commandStart = commands.length
  try {
    await expect(ranked.toArray()).resolves.toStrictEqual([
      { customerId: "c1", total: 110 },
      { customerId: "c2", total: 65 },
    ])
    expect(aggregate.mock.calls[0]?.[0]).toStrictEqual([
      { $match: { status: "paid" } },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
      {
        $sort: new Map([
          ["total", -1],
          ["_id", 1],
        ]),
      },
      { $limit: 10 },
      { $project: { _id: 0, customerId: "$_id", total: 1 } },
    ])
    const command = commands
      .slice(commandStart)
      .find((event) => event.commandName === "aggregate" && event.command.aggregate === name)
    expect(command?.command.pipeline).toStrictEqual([
      { $match: { status: "paid" } },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
      {
        $sort: new Map([
          ["total", -1],
          ["_id", 1],
        ]),
      },
      { $limit: 10 },
      { $project: { _id: 0, customerId: "$_id", total: 1 } },
    ])
  } finally {
    aggregate.mockRestore()
    await session.endSession()
  }
})

it("uses the customer key to order tied totals", async () => {
  const name = `ranked_branch_ties_${new api.ObjectId().toHexString()}`
  const definition = api.collection(name, {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]),
  })
  await first.collection(name).insertMany([
    { _id: new api.ObjectId(), customer_id: "c3", amount: 65, status: "paid" },
    { _id: new api.ObjectId(), customer_id: "c2", amount: 65, status: "paid" },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const tiedTotals = bound
    .aggregate()
    .match({ status: "paid" })
    .group({ _id: "$customerId", total: { $sum: "$amount" } })
    .sort({ total: -1, _id: 1 })
  await expect(tiedTotals.toArray()).resolves.toStrictEqual([
    { _id: "c2", total: 65 },
    { _id: "c3", total: 65 },
  ])
})

it("keeps independent branches and source results stable over six executions", async () => {
  const { session, bound } = await seedRankedBranches()
  const filter = { status: "paid" } as const
  const group = { _id: "$customerId", total: { $sum: "$amount" } } as const
  const totals = bound.aggregate({ session }).match(filter).group(group)
  Object.assign(filter, { status: "open" })
  Object.assign(group, { total: { $sum: "$customerId" } })
  const qualifying = totals.match({ total: { $gte: 100 } })
  const ranking = { total: -1, _id: 1 } as const
  const ranked = totals.sort(ranking).limit(10).project({ _id: 0, customerId: "$_id", total: 1 })
  Object.assign(ranking, { total: 1 })
  const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
  try {
    await expect(qualifying.toArray()).resolves.toStrictEqual([{ _id: "c1", total: 110 }])
    const rankedAsyncRows: Awaited<ReturnType<typeof ranked.toArray>> = []
    for await (const row of ranked) rankedAsyncRows.push(row)
    expect(rankedAsyncRows).toStrictEqual([
      { customerId: "c1", total: 110 },
      { customerId: "c2", total: 65 },
    ])
    const sourceRows = await totals.toArray()
    expect(sourceRows).toHaveLength(2)
    expect(sourceRows).toEqual(
      expect.arrayContaining([
        { _id: "c1", total: 110 },
        { _id: "c2", total: 65 },
      ]),
    )
    const repeatedSourceRows: typeof sourceRows = []
    for await (const row of totals) repeatedSourceRows.push(row)
    expect(repeatedSourceRows).toHaveLength(2)
    expect(repeatedSourceRows).toEqual(expect.arrayContaining(sourceRows))
    await expect(ranked.toArray()).resolves.toStrictEqual(rankedAsyncRows)
    const qualifyingAsyncRows: typeof sourceRows = []
    for await (const row of qualifying) qualifyingAsyncRows.push(row)
    expect(qualifyingAsyncRows).toStrictEqual([{ _id: "c1", total: 110 }])
    expect(new Set(aggregate.mock.results.map(({ value }) => value)).size).toBe(6)
    expect(aggregate.mock.calls.every((call) => call[1]?.session === session)).toBe(true)
  } finally {
    aggregate.mockRestore()
    await session.endSession()
  }
})

it("sorts a skipped page by its projected alias", async () => {
  const { name, session, totals } = await seedRankedBranches()
  const page = totals
    .sort({ total: -1, _id: 1 })
    .skip(1)
    .limit(10)
    .project({ _id: 0, customerId: "$_id", total: 1 })
    .sort({ customerId: 1 })
  const commandStart = commands.length
  try {
    await expect(page.toArray()).resolves.toStrictEqual([{ customerId: "c2", total: 65 }])
    const command = commands
      .slice(commandStart)
      .find((event) => event.commandName === "aggregate" && event.command.aggregate === name)
    expect(command?.command.pipeline.slice(-5)).toStrictEqual([
      {
        $sort: new Map([
          ["total", -1],
          ["_id", 1],
        ]),
      },
      { $skip: 1 },
      { $limit: 10 },
      { $project: { _id: 0, customerId: "$_id", total: 1 } },
      { $sort: new Map([["customerId", 1]]) },
    ])
  } finally {
    await session.endSession()
  }
})

it("rejects invalid sort and paging inputs before driver calls", async () => {
  const name = `ranked_branch_width_${new api.ObjectId().toHexString()}`
  const { fields, values, wideSort } = wideSortFixture(api.number)
  const definition = api.collection(name, { id: api.objectId("_id"), ...fields })
  await first.collection(name).insertOne({ _id: new api.ObjectId(), ...values })
  const bound = api.mongoshape(first, { schema: { values: definition } }).values
  const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
  try {
    await expect(bound.aggregate().sort(wideSort).limit(1).toArray()).resolves.toHaveLength(1)
    const callsBeforeInvalid = aggregate.mock.calls.length
    const tooWideSort = { id: 1, ...wideSort }
    // @ts-expect-error invalid sort keys or direction
    expect(() => bound.aggregate().sort(tooWideSort)).toThrow(api.MongoShapeValidationError)
    const totals = bound.aggregate().group({ _id: null, total: { $sum: "$field0" } })
    // @ts-expect-error invalid sort keys or direction
    expect(() => totals.sort({})).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid sort keys or direction
    expect(() => totals.sort({ missing: 1 })).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid sort keys or direction
    expect(() => totals.sort({ total: 0 })).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid sort or page argument
    expect(() => totals.skip(-1)).toThrow(api.MongoShapeValidationError)
    expect(() => totals.skip(Number.MAX_SAFE_INTEGER + 1)).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid sort or page argument
    expect(() => totals.limit(0)).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid sort or page argument
    expect(() => totals.limit(1.5)).toThrow(api.MongoShapeValidationError)
    expect(() => totals.limit(Number.MAX_SAFE_INTEGER + 1)).toThrow(api.MongoShapeValidationError)
    expect(aggregate.mock.calls).toHaveLength(callsBeforeInvalid)
  } finally {
    aggregate.mockRestore()
  }
})

it("preserves mapped sort priority when stored names look like integer keys", async () => {
  const definition = api.collection("ranked_integer_sort", {
    id: api.objectId("_id"),
    first: api.string("z"),
    second: api.string("1"),
  })
  await first.collection("ranked_integer_sort").insertMany([
    { _id: new api.ObjectId(), z: "a", 1: "z" },
    { _id: new api.ObjectId(), z: "b", 1: "a" },
  ])
  const bound = api.mongoshape(first, { schema: { values: definition } }).values
  const commandStart = commands.length

  await expect(
    bound.aggregate().sort({ first: 1, second: 1 }).project({ id: 0 }).toArray(),
  ).resolves.toStrictEqual([
    { first: "a", second: "z" },
    { first: "b", second: "a" },
  ])

  const command = commands
    .slice(commandStart)
    .find(
      (event) =>
        event.commandName === "aggregate" && event.command.aggregate === "ranked_integer_sort",
    )
  expect([
    ...(command?.command.pipeline.find((stage: Document) => stage.$sort)?.$sort.keys() ?? []),
  ]).toStrictEqual(["z", "1"])
})

it("maps nested source paths when sorting an aggregate", async () => {
  const name = `ranked_branch_nested_sort_${new api.ObjectId().toHexString()}`
  const definition = api.collection(name, {
    id: api.objectId("_id"),
    shipping: api.object("shipping_address", {
      postalCode: api.string("postal_code"),
    }),
  })
  await first.collection(name).insertOne({
    _id: new api.ObjectId(),
    shipping_address: { postal_code: "10558" },
  })
  const bound = api.mongoshape(first, { schema: { values: definition } }).values
  const commandStart = commands.length

  await bound.aggregate().sort({ "shipping.postalCode": 1 }).toArray()

  const command = commands
    .slice(commandStart)
    .find((event) => event.commandName === "aggregate" && event.command.aggregate === name)
  expect(command?.command.pipeline).toContainEqual({
    $sort: new Map([["shipping_address.postal_code", 1]]),
  })
})

it("applies repeated paging stages without adding a sort", async () => {
  const definition = api.collection("ranked_unsorted_paging", {
    id: api.objectId("_id"),
    label: api.string(),
  })
  await first.collection("ranked_unsorted_paging").insertMany([
    { _id: new api.ObjectId(), label: "a" },
    { _id: new api.ObjectId(), label: "b" },
    { _id: new api.ObjectId(), label: "c" },
  ])
  const bound = api.mongoshape(first, { schema: { values: definition } }).values
  const query = bound.aggregate().skip(0).skip(1).limit(3).limit(1)

  await expect(query.toArray()).resolves.toHaveLength(1)

  const command = commands
    .slice()
    .find(
      (event) =>
        event.commandName === "aggregate" && event.command.aggregate === "ranked_unsorted_paging",
    )
  expect(command?.command.pipeline.slice(-4)).toStrictEqual([
    { $skip: 0 },
    { $skip: 1 },
    { $limit: 3 },
    { $limit: 1 },
  ])
  expect(command?.command.pipeline.some((stage: Document) => stage.$sort)).toBe(false)
})
