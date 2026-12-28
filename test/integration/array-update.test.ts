import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase } from "../helpers/database.ts"

const { client, first } = useDatabase()

it("pushes one scalar through mapped array paths without reading documents", async () => {
  let defaultCalls = 0
  const definition = api.collection("partial_update_push", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
    amount: api.number(),
    tags: api.array(api.oneOf(["open", "paid", "expedite"]).nullable()),
    shipping: api
      .object("shipping_address", { labels: api.array("label_list", api.string()) })
      .nullable()
      .optional(),
    note: api
      .string()
      .optional()
      .default(() => {
        defaultCalls++
        return "default"
      }),
  })
  const native = first.collection("partial_update_push")
  const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  await native.insertMany([
    {
      _id: ids[0],
      status: "paid",
      amount: 1,
      tags: ["paid"],
      shipping_address: { label_list: [] },
    },
    {
      _id: ids[1],
      status: "paid",
      amount: 2,
      tags: ["open"],
      shipping_address: { label_list: [] },
    },
    {
      _id: ids[2],
      status: "open",
      amount: 3,
      tags: ["open"],
      shipping_address: { label_list: [] },
    },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
  const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")
  const findOneSpy = vi.spyOn(api.Collection.prototype, "findOne")
  const findSpy = vi.spyOn(api.Collection.prototype, "find")

  expect(await bound.updateOne({ id: ids[0] }, { $push: { tags: "paid" } })).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
  })
  expect(await bound.updateMany({ status: "paid" }, { $push: { tags: "paid" } })).toStrictEqual({
    matchedCount: 2,
    modifiedCount: 2,
  })
  expect(await bound.updateOne({ id: ids[1] }, { $push: { tags: null } })).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
  })
  expect(
    await bound.updateOne({ id: ids[0] }, { $push: { tags: "paid" }, $inc: { amount: 1 } }),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(
    await bound.updateOne(
      { shipping: { $hasValue: true }, id: ids[0] },
      { $push: { "shipping.labels": "fragile" } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(
    await bound.updateOne({ id: new api.ObjectId() }, { $push: { tags: "paid" } }),
  ).toStrictEqual({
    matchedCount: 0,
    modifiedCount: 0,
  })
  expect(updateOneSpy.mock.calls[3]![1]).toMatchObject({
    $push: { "shipping_address.label_list": "fragile" },
  })
  expect(updateOneSpy).toHaveBeenCalledTimes(5)
  expect(updateManySpy).toHaveBeenCalledTimes(1)
  expect(findOneSpy).not.toHaveBeenCalled()
  expect(findSpy).not.toHaveBeenCalled()
  expect(defaultCalls).toBe(0)
  for (const filter of [
    { id: ids[0] },
    { id: ids[0], shipping: { $exists: true } },
    { $or: [{ id: ids[0], shipping: { $hasValue: true } }, { id: ids[1] }] },
  ])
    await expect(
      // @ts-expect-error invalid array update
      bound.updateOne(filter, { $push: { "shipping.labels": "fragile" } }),
    ).rejects.toMatchObject({ path: "shipping.labels", reason: "unsafeNestedUpdate" })
  findOneSpy.mockClear()
  findSpy.mockClear()
  expect(await native.findOne({ _id: ids[0] })).toMatchObject({
    tags: ["paid", "paid", "paid", "paid"],
    amount: 2,
    shipping_address: { label_list: ["fragile"] },
  })
  expect(await native.findOne({ _id: ids[1] })).toMatchObject({ tags: ["open", "paid", null] })
  expect(await native.findOne({ _id: ids[2] })).toMatchObject({ tags: ["open"] })
  const legacyIds = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  await native.insertMany([
    { _id: legacyIds[0], status: "open", shipping_address: { label_list: [] } },
    { _id: legacyIds[1], status: "open", tags: null, shipping_address: { label_list: [] } },
    { _id: legacyIds[2], status: "open", tags: "open", shipping_address: { label_list: [] } },
  ])
  expect(await bound.updateOne({ id: legacyIds[0] }, { $push: { tags: "paid" } })).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
  })
  expect(await native.findOne({ _id: legacyIds[0] })).toMatchObject({ tags: ["paid"] })
  await expect(
    bound.updateOne({ id: legacyIds[1] }, { $push: { tags: "paid" } }),
  ).rejects.toBeInstanceOf(Error)
  await expect(
    bound.updateOne({ id: legacyIds[2] }, { $push: { tags: "paid" } }),
  ).rejects.toBeInstanceOf(Error)
})

it("adds one scalar per array value through mapped paths without reading documents", async () => {
  let defaultCalls = 0
  const definition = api.collection("partial_update_add_to_set", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
    amount: api.number(),
    tags: api.array(api.oneOf(["open", "paid", "expedite"]).nullable()),
    dates: api.array(api.date()),
    refs: api.array(api.objectId()),
    shipping: api
      .object("shipping_address", { labels: api.array("label_list", api.string()) })
      .nullable()
      .optional(),
    note: api
      .string()
      .optional()
      .default(() => {
        defaultCalls++
        return "default"
      }),
  })
  const native = first.collection("partial_update_add_to_set")
  const nativeReference = first.collection("partial_update_add_to_set_reference")
  const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  const referenceIds = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  const date = new Date("2026-01-02T03:04:05.000Z")
  const ref = new api.ObjectId()
  await native.insertMany([
    {
      _id: ids[0],
      status: "paid",
      amount: 1,
      tags: ["paid", "paid"],
      dates: [],
      refs: [],
      shipping_address: { label_list: [] },
    },
    {
      _id: ids[1],
      status: "paid",
      amount: 2,
      tags: ["open"],
      dates: [],
      refs: [],
      shipping_address: { label_list: [] },
    },
    {
      _id: ids[2],
      status: "open",
      amount: 3,
      tags: ["open"],
      dates: [],
      refs: [],
      shipping_address: { label_list: [] },
    },
  ])
  await nativeReference.insertMany([
    { _id: referenceIds[0], status: "paid", amount: 1, tags: ["paid", "paid"] },
    { _id: referenceIds[1], status: "paid", amount: 2, tags: ["open"] },
    { _id: referenceIds[2], status: "open", amount: 3, tags: ["open"] },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
  const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")
  const findOneSpy = vi.spyOn(api.Collection.prototype, "findOne")
  const findSpy = vi.spyOn(api.Collection.prototype, "find")
  const session = client.startSession()
  try {
    expect(
      await bound.updateOne({ id: ids[0] }, { $addToSet: { tags: "paid" } }, { session }),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 0 })
    expect(
      await bound.updateOne({ id: ids[0] }, { $addToSet: { tags: "expedite" } }),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(
      await bound.updateOne({ id: ids[0] }, { $addToSet: { tags: "expedite" } }),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 0 })
    expect(
      await bound.updateMany(
        { status: "paid" },
        { $addToSet: { tags: "paid" }, $inc: { amount: 1 } },
      ),
    ).toStrictEqual({ matchedCount: 2, modifiedCount: 2 })
    expect(await bound.updateOne({ id: ids[1] }, { $addToSet: { tags: null } })).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 1,
    })
    expect(
      await bound.updateOne({ id: ids[1] }, { $addToSet: { dates: date, refs: ref } }),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(
      await bound.updateOne(
        { shipping: { $hasValue: true }, id: ids[0] },
        { $addToSet: { "shipping.labels": "fragile" } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(updateOneSpy.mock.calls[5]![1]).toMatchObject({
      $addToSet: { "shipping_address.label_list": "fragile" },
    })
    expect(updateOneSpy.mock.calls[0]![2]?.session).toBe(session)
    expect(updateManySpy).toHaveBeenCalledTimes(1)
    expect(findOneSpy).not.toHaveBeenCalled()
    expect(findSpy).not.toHaveBeenCalled()
    expect(defaultCalls).toBe(0)
    expect(
      await nativeReference.updateMany(
        { status: "paid" },
        { $addToSet: { tags: "paid" }, $inc: { amount: 1 } },
      ),
    ).toMatchObject({ matchedCount: 2, modifiedCount: 2 })
    expect(await nativeReference.findOne({ _id: referenceIds[0] })).toMatchObject({
      tags: ["paid", "paid"],
      amount: 2,
    })
    expect(await nativeReference.findOne({ _id: referenceIds[1] })).toMatchObject({
      tags: ["open", "paid"],
      amount: 3,
    })
    expect(await nativeReference.findOne({ _id: referenceIds[2] })).toMatchObject({
      tags: ["open"],
      amount: 3,
    })
    findOneSpy.mockClear()
    findSpy.mockClear()
    expect(await native.findOne({ _id: ids[0] })).toMatchObject({
      tags: ["paid", "paid", "expedite"],
      amount: 2,
      shipping_address: { label_list: ["fragile"] },
    })
    expect(await native.findOne({ _id: ids[1] })).toMatchObject({
      tags: ["open", "paid", null],
      dates: [date],
      refs: [ref],
    })
    expect(await native.findOne({ _id: ids[2] })).toMatchObject({ tags: ["open"], amount: 3 })
    const legacyId = new api.ObjectId()
    await native.insertOne({
      _id: legacyId,
      status: "open",
      amount: 4,
      tags: "open",
      dates: [],
      refs: [],
    })
    await expect(
      bound.updateOne({ id: legacyId }, { $addToSet: { tags: "paid" } }),
    ).rejects.toBeInstanceOf(Error)
    const missingArrayId = new api.ObjectId()
    await native.insertOne({
      _id: missingArrayId,
      status: "open",
      amount: 5,
      dates: [],
      refs: [],
    })
    expect(
      await bound.updateOne({ id: missingArrayId }, { $addToSet: { tags: "paid" } }),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(await native.findOne({ _id: missingArrayId })).toMatchObject({ tags: ["paid"] })
    const nullArrayId = new api.ObjectId()
    await native.insertOne({
      _id: nullArrayId,
      status: "open",
      amount: 6,
      tags: null,
      dates: [],
      refs: [],
    })
    await expect(
      bound.updateOne({ id: nullArrayId }, { $addToSet: { tags: "paid" } }),
    ).rejects.toBeInstanceOf(Error)
    const disjointId = new api.ObjectId()
    await native.insertOne({
      _id: disjointId,
      status: "open",
      amount: 0,
      tags: [],
      dates: [],
      refs: [],
    })
    for (const update of [
      { $push: { tags: "paid" }, $addToSet: { tags: "paid" } },
      { $set: { tags: ["paid"] }, $addToSet: { tags: "paid" } },
      { $unset: { tags: 1 }, $addToSet: { tags: "paid" } },
      { $inc: { amount: 1 }, $addToSet: { amount: 1 } },
    ])
      // @ts-expect-error invalid array update
      await expect(bound.updateOne({ id: disjointId }, update)).rejects.toBeInstanceOf(
        api.MongoShapeValidationError,
      )
    const partialResult = { modifiedCount: 1 }
    const updateError = Object.assign(
      new api.MongoServerError({ message: "controlled add-to-set failure", code: 91 }),
      { result: partialResult },
    )
    updateManySpy.mockClear()
    updateManySpy.mockRejectedValueOnce(updateError)
    await expect(bound.updateMany({}, { $addToSet: { tags: "paid" } })).rejects.toBe(updateError)
    expect(updateError.result).toBe(partialResult)
    expect(updateManySpy).toHaveBeenCalledTimes(1)
    expect(defaultCalls).toBe(0)
  } finally {
    await session.endSession()
  }
})
