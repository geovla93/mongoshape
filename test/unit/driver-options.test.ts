import { expect, it, vi } from "vitest"
import { MongoClient } from "mongodb"
import { collection, mongoshape, objectId, string } from "../../src/index.ts"
import { driverDb, findCursor, aggregateCursor } from "../helpers/driver.ts"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
})

it("maps and snapshots options for each execution of lazy find and aggregate queries", async () => {
  const find = vi.fn((..._args: unknown[]) =>
    findCursor({
      async next() {
        return null
      },
      async close() {},
    }),
  )
  const aggregate = vi.fn((..._args: unknown[]) =>
    aggregateCursor({
      async next() {
        return null
      },
      async close() {},
    }),
  )
  const bound = mongoshape(driverDb({ find, aggregate }), { schema: { orders } }).orders
  const session = new MongoClient("mongodb://127.0.0.1:27017").startSession()
  const hint: { customerId: 1 | -1 } = { customerId: 1 }
  const collation = { locale: "en", strength: 2 as const }
  const findQuery = bound.find({}, { session, hint, collation, maxTimeMS: 100, batchSize: 5 })
  const aggregateQuery = bound
    .aggregate({ session, hint, collation, maxTimeMS: 100, batchSize: 5 })
    .match({ customerId: "c1" })
  const zeroBatchQuery = bound.aggregate({ batchSize: 0 })
  hint.customerId = -1
  collation.locale = "fr"
  await findQuery.toArray()
  await findQuery.toArray()
  await aggregateQuery.toArray()
  await aggregateQuery.toArray()
  await zeroBatchQuery.toArray()
  await session.endSession()
  expect(find.mock.calls.map((call) => call[1])).toHaveLength(2)
  expect(find.mock.calls[0]![1]).toMatchObject({
    hint: { customer_id: 1 },
    collation: { locale: "en" },
    maxTimeMS: 100,
    batchSize: 5,
  })
  expect(aggregate.mock.calls[0]![1]).toMatchObject({
    hint: { customer_id: 1 },
    collation: { locale: "en" },
    maxTimeMS: 100,
    batchSize: 5,
  })
  expect(aggregate.mock.calls[0]![1]).not.toHaveProperty("cursor")
  expect(find.mock.calls[1]![1]).toHaveProperty("session", session)
  expect(aggregate.mock.calls[1]![1]).toHaveProperty("session", session)
  expect(aggregate.mock.calls[2]![1]).toMatchObject({ cursor: { batchSize: 0 } })
})

it("rejects unsupported and invalid operation options before driver work", async () => {
  const find = vi.fn()
  const updateOne = vi.fn()
  const bound = mongoshape(driverDb({ find, updateOne }), { schema: { orders } }).orders
  expect(() => bound.find({}, { allowDiskUse: "yes" } as never)).toThrow(
    expect.objectContaining({ phase: "input", path: "allowDiskUse", reason: "invalidOption" }),
  )
  expect(() => bound.find({}, { collation: { locale: "en", invalid: true } } as never)).toThrow(
    expect.objectContaining({
      phase: "input",
      path: "collation.invalid",
      reason: "unsupportedOption",
    }),
  )
  await expect(
    bound.updateOne({ id: { $exists: true } }, { $set: { customerId: "c2" } }, {
      batchSize: 2,
    } as never),
  ).rejects.toMatchObject({
    phase: "input",
    path: "batchSize",
    reason: "unsupportedOption",
  })
  expect(find).not.toHaveBeenCalled()
  expect(updateOne).not.toHaveBeenCalled()
})

it("rejects malformed hints, numeric values and nested or cyclic collations", () => {
  const bound = mongoshape(driverDb({ find: vi.fn() }), { schema: { orders } }).orders
  const cyclic: Record<string, unknown> = { locale: "en" }
  cyclic.extra = cyclic
  for (const hint of [
    "",
    {},
    { customerId: 0 },
    { customerId: "bogus" },
    { customerId: 1, missing: 1 },
  ]) {
    expect(() => bound.find({}, { hint } as never)).toThrow()
  }
  for (const batchSize of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => bound.find({}, { batchSize })).toThrow()
  }
  for (const maxTimeMS of [-1, 1.5, Number.NaN, Infinity, 2_147_483_648]) {
    expect(() => bound.find({}, { maxTimeMS })).toThrow()
  }
  expect(() => bound.find({}, { maxTimeMS: 2_147_483_647 })).not.toThrow()
  expect(() =>
    bound.find({}, { collation: { locale: "en", extra: { nested: true } } } as never),
  ).toThrow()
  expect(() => bound.find({}, { collation: cyclic } as never)).toThrow()
})

it("requires a sort when find options enable disk use", async () => {
  const bound = mongoshape(driverDb({ find: vi.fn() }), { schema: { orders } }).orders
  // @ts-expect-error allowDiskUse requires a sort.
  expect(() => bound.find({}, { allowDiskUse: true })).toThrow(
    expect.objectContaining({ path: "allowDiskUse", reason: "invalidOption" }),
  )
  // @ts-expect-error allowDiskUse requires a sort.
  expect(() => bound.find({}, { allowDiskUse: false })).toThrow(
    expect.objectContaining({ path: "allowDiskUse", reason: "invalidOption" }),
  )
  // @ts-expect-error allowDiskUse requires a sort.
  await expect(bound.findOne({}, { allowDiskUse: true })).rejects.toMatchObject({
    path: "allowDiskUse",
    reason: "invalidOption",
  })
  // @ts-expect-error allowDiskUse requires a sort.
  await expect(bound.findOne({}, { allowDiskUse: false })).rejects.toMatchObject({
    path: "allowDiskUse",
    reason: "invalidOption",
  })
})

it("snapshots option object properties once when creating a lazy query", () => {
  const find = vi.fn()
  const bound = mongoshape(driverDb({ find }), { schema: { orders } }).orders
  let descriptorReads = 0
  const options = new Proxy(
    { hint: { customerId: 1 as const }, maxTimeMS: 100 },
    {
      getOwnPropertyDescriptor(target, key) {
        if (key === "hint") descriptorReads++
        return Reflect.getOwnPropertyDescriptor(target, key)
      },
    },
  )
  bound.find({}, options)
  expect(descriptorReads).toBe(1)
})
