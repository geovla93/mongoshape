import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { first, id, commands } = useDatabase()

it("guards nested changes with unconditional parent conditions for every update operator", async () => {
  const definition = api.collection("guarded_nested_changes", {
    id: api.objectId("_id"),
    shipping: api
      .object("shipping_address", {
        postalCode: api.string("postal_code"),
        revision: api.number(),
        label: api.string().optional(),
      })
      .nullable()
      .optional(),
    optionalAddress: api
      .object("optional_address", { postalCode: api.string("postal_code") })
      .optional(),
  })
  const native = first.collection("guarded_nested_changes")
  const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  const optionalAddressId = new api.ObjectId()
  await native.insertMany([
    { _id: ids[0], shipping_address: { postal_code: "10558", revision: 1, label: "old" } },
    { _id: ids[1], shipping_address: null },
    { _id: ids[2] },
    { _id: optionalAddressId, optional_address: { postal_code: "10000" } },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
  const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")

  const storedBefore = await native.findOne({ _id: ids[0] })
  expect(
    await bound.updateOne(
      { id: ids[0], shipping: { $hasValue: true } },
      { $set: { "shipping.postalCode": "11527" } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  const postalCommand = commands.findLast(
    (event) => event.commandName === "update" && event.command.update === "guarded_nested_changes",
  )
  expect(postalCommand!.command.updates[0]).toMatchObject({
    q: {
      $and: expect.arrayContaining([
        { _id: ids[0] },
        { shipping_address: { $exists: true, $ne: null } },
      ]),
    },
    u: { $set: { "shipping_address.postal_code": "11527" } },
  })
  const storedAfter = await native.findOne({ _id: ids[0] })
  expect(storedAfter).toStrictEqual({
    ...storedBefore,
    shipping_address: { ...storedBefore!.shipping_address, postal_code: "11527" },
  })
  expect(
    await bound.updateOne(
      {
        shipping: { $hasValue: true },
        $or: [{ id: ids[0] }, { id: ids[1] }],
      },
      { $set: { "shipping.postalCode": "11527" } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 0 })
  expect(
    await bound.updateOne(
      { $and: [{ id: ids[0] }, { shipping: { $ne: null } }] },
      { $inc: { "shipping.revision": 2 } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(
    await bound.updateMany(
      { id: ids[0], shipping: { $hasValue: true } },
      { $unset: { "shipping.label": 1 } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(updateOneSpy.mock.calls[0]![0]).toMatchObject({
    $and: expect.arrayContaining([{ shipping_address: { $exists: true, $ne: null } }]),
  })
  expect(updateOneSpy.mock.calls[0]![1]).toMatchObject({
    $set: { "shipping_address.postal_code": "11527" },
  })
  expect(await native.findOne({ _id: ids[0] })).toMatchObject({
    shipping_address: { postal_code: "11527", revision: 3 },
  })
  expect(await native.findOne({ _id: ids[0] })).not.toHaveProperty("shipping_address.label")

  expect(
    await bound.updateMany(
      { shipping: { $hasValue: true } },
      { $set: { "shipping.postalCode": "10001" } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(updateManySpy.mock.calls.at(-1)![0]).toMatchObject({
    $and: expect.arrayContaining([{ shipping_address: { $exists: true, $ne: null } }]),
  })
  expect(await native.findOne({ _id: ids[1] })).toStrictEqual({
    _id: ids[1],
    shipping_address: null,
  })
  expect(await native.findOne({ _id: ids[2] })).toStrictEqual({ _id: ids[2] })
  expect(
    await bound.updateOne(
      { id: optionalAddressId, optionalAddress: { $hasValue: true } },
      { $set: { "optionalAddress.postalCode": "10004" } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(await native.findOne({ _id: optionalAddressId })).toStrictEqual({
    _id: optionalAddressId,
    optional_address: { postal_code: "10004" },
  })
  expect(
    await bound.updateOne(
      { id: ids[1], shipping: { $hasValue: true } },
      { $set: { "shipping.postalCode": "10002" } },
    ),
  ).toStrictEqual({ matchedCount: 0, modifiedCount: 0 })
  expect(
    await bound.updateOne(
      { id: ids[2], shipping: { $ne: null } },
      { $set: { "shipping.postalCode": "10003" } },
    ),
  ).toStrictEqual({ matchedCount: 0, modifiedCount: 0 })
  expect(
    await bound.updateOne(
      { id: ids[2] },
      { $set: { shipping: { postalCode: "10005", revision: 5, label: "created" } } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(await native.findOne({ _id: ids[2] })).toStrictEqual({
    _id: ids[2],
    shipping_address: { postal_code: "10005", revision: 5, label: "created" },
  })

  updateOneSpy.mockClear()
  updateManySpy.mockClear()
  for (const filter of [
    { id: ids[0] },
    { shipping: { $exists: true } },
    { $nor: [{ shipping: { $hasValue: true } }] },
    { $or: [{ id: ids[0] }, { shipping: { $ne: null } }] },
    {
      $or: [
        { id: ids[0], shipping: { $hasValue: true } },
        { id: ids[1], shipping: { $hasValue: true } },
      ],
    },
    { $and: [{ id: ids[0] }, { $or: [{ shipping: { $hasValue: true } }, { id: ids[1] }] }] },
  ]) {
    await expect(
      // @ts-expect-error missing parent condition or invalid update
      bound.updateOne(filter, { $set: { "shipping.postalCode": "10558" } }),
    ).rejects.toMatchObject({
      operation: "updateOne",
      phase: "input",
      path: "shipping.postalCode",
      reason: "unsafeNestedUpdate",
    })
  }
  const emptyFilter: { shipping?: { $hasValue: true } } = { shipping: { $hasValue: true } }
  delete emptyFilter.shipping
  for (const filter of [{}, emptyFilter]) {
    await expect(
      // @ts-expect-error missing parent condition or invalid update
      bound.updateOne(filter, { $set: { "shipping.postalCode": "10558" } }),
    ).rejects.toMatchObject({ path: "shipping.postalCode", reason: "unsafeNestedUpdate" })
    await expect(
      // @ts-expect-error missing parent condition or invalid update
      bound.updateMany(filter, { $set: { "shipping.postalCode": "10558" } }),
    ).rejects.toMatchObject({ path: "shipping.postalCode", reason: "unsafeNestedUpdate" })
  }
  await expect(
    // @ts-expect-error missing parent condition or invalid update
    bound.updateMany({ id: ids[0] }, { $set: { "shipping.postalCode": 10558 } }),
  ).rejects.toMatchObject({
    operation: "updateMany",
    phase: "input",
    path: "shipping.postalCode",
    storedPath: "shipping_address.postal_code",
    reason: "unsafeNestedUpdate",
  })
  await expect(
    bound.updateOne(
      { shipping: { $hasValue: true } },
      // @ts-expect-error missing parent condition or invalid update
      { $set: { "shipping.postalCode": 10558 } },
    ),
  ).rejects.toMatchObject({
    path: "shipping.postalCode",
    storedPath: "shipping_address.postal_code",
    reason: "typeMismatch",
    expected: "string",
    actual: "number",
  })
  expect(updateOneSpy).not.toHaveBeenCalled()
  expect(updateManySpy).not.toHaveBeenCalled()

  let enumerations = 0
  const unstableFilter = new Proxy(
    { id: ids[0], shipping: { $hasValue: true } },
    {
      ownKeys(target) {
        enumerations += 1
        return enumerations === 1 ? ["id"] : Reflect.ownKeys(target)
      },
    },
  )
  await expect(
    // @ts-expect-error missing parent condition or invalid update
    bound.updateOne(unstableFilter, { $set: { "shipping.postalCode": "10558" } }),
  ).rejects.toMatchObject({ path: "shipping.postalCode", reason: "unsafeNestedUpdate" })
  expect(updateOneSpy).not.toHaveBeenCalled()
  expect(enumerations).toBe(1)
})

it("allows literal and dynamically empty updateMany filters to update their separate sets", async () => {
  const results = []
  for (const [name, makeFilter] of [
    ["partial_update_empty_literal", () => ({})],
    [
      "partial_update_empty_dynamic",
      () => {
        const filter: { status?: string } = { status: "open" }
        delete filter.status
        return filter
      },
    ],
  ] as const) {
    const definition = api.collection(name, {
      id: api.objectId("_id"),
      status: api.string(),
    })
    const native = first.collection(name)
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
    await native.insertMany(ids.map((_id) => ({ _id, status: "open" })))
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

    expect(await bound.updateMany(makeFilter(), { $set: { status: "paid" } })).toStrictEqual({
      matchedCount: 3,
      modifiedCount: 3,
    })
    const rows = await native.find({}).toArray()
    results.push({
      ids: new Set(rows.map((row) => row._id.toHexString())),
      statuses: rows.map((row) => row.status).sort(),
    })
    expect(results.at(-1)!.ids).toEqual(new Set(ids.map((value) => value.toHexString())))
  }
  expect(results.map((result) => result.statuses)).toEqual([
    ["paid", "paid", "paid"],
    ["paid", "paid", "paid"],
  ])
})

it.each([
  ["literal", () => ({})],
  [
    "dynamically emptied",
    () => {
      const filter: { customerId?: string } = { customerId: "c1" }
      delete filter.customerId
      return filter
    },
  ],
] as const)(
  "rejects a %s empty updateOne filter before the driver call",
  async (_name, makeFilter) => {
    const definition = api.collection("empty_single_update_filter", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

    // @ts-expect-error missing parent condition or invalid update
    const error = await validationError(bound.updateOne(makeFilter(), { $set: { status: "paid" } }))
    expect(error).toMatchObject({
      operation: "updateOne",
      phase: "input",
      path: "filter",
      reason: "emptyFilter",
    })
    expect(updateOneSpy).not.toHaveBeenCalled()
  },
)

it("rejects an updateOne filter whose only OR branch can match every document", async () => {
  const definition = api.collection("unrestricted_update_filter", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

  await expect(
    bound.updateOne({ $or: [{ id }, {}] }, { $set: { status: "paid" } }),
  ).rejects.toMatchObject({
    operation: "updateOne",
    phase: "input",
    path: "filter",
    reason: "emptyFilter",
  })
  expect(updateOneSpy).not.toHaveBeenCalled()
})

it("allows a restricted updateOne filter alongside an unrestricted OR branch", async () => {
  const definition = api.collection("restricted_update_filter", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
  })
  const native = first.collection("restricted_update_filter")
  const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  await native.insertMany(ids.map((_id) => ({ _id, status: "open" })))
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

  expect(
    await bound.updateOne(
      { id: ids[0], $or: [{ status: "paid" }, {}] },
      { $set: { status: "paid" } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect((await native.find({}).toArray()).map((row) => row.status).sort()).toEqual([
    "open",
    "open",
    "paid",
  ])
})

it("updates one document when multiple documents match", async () => {
  const definition = api.collection("single_update_multiple_matches", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
  })
  const native = first.collection("single_update_multiple_matches")
  const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  await native.insertMany(ids.map((_id) => ({ _id, status: "open" })))
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

  expect(await bound.updateOne({ status: "open" }, { $set: { status: "paid" } })).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
  })
  expect((await native.find({}).toArray()).filter((row) => row.status === "paid")).toHaveLength(1)
})

it("maps and permits a nested stored `_id` change", async () => {
  const definition = api.collection("nested_id_update", {
    id: api.objectId("_id"),
    metadata: api.object({ id: api.objectId("_id") }),
  })
  const native = first.collection("nested_id_update")
  const rootId = new api.ObjectId()
  const nestedId = new api.ObjectId()
  const replacementId = new api.ObjectId()
  await native.insertOne({ _id: rootId, metadata: { _id: nestedId } })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

  expect(
    await bound.updateOne({ id: rootId }, { $set: { "metadata.id": replacementId } }),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(await native.findOne({ _id: rootId })).toMatchObject({
    _id: rootId,
    metadata: { _id: replacementId },
  })
})
