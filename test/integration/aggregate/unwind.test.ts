import type { Collection, Document } from "mongodb"
import { it, expect, vi } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase } from "../../helpers/database.ts"

const { client, first: database } = useDatabase()

it("maps the array field and validates each emitted element row", async () => {
  const definition = api.collection("unwind_orders", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
    tags: api
      .array(api.oneOf(["sale", "vip"]).nullable())
      .nullable()
      .optional(),
    addresses: api
      .array("address_list", api.object({ postalCode: api.string("postal_code") }))
      .optional(),
    groups: api.array(api.array(api.string())).optional(),
  })
  const native = database.collection("unwind_orders")
  const capturedPipelines: (Document[] | undefined)[] = []
  const nativeAggregate = api.Collection.prototype.aggregate
  const aggregateSpy = vi.spyOn(api.Collection.prototype, "aggregate").mockImplementation(function (
    this: Collection,
    pipeline,
    ...args
  ) {
    capturedPipelines.push(pipeline)
    return nativeAggregate.call(this, pipeline, ...args)
  })
  const bound = api.mongoshape(database, { schema: { orders: definition } }).orders
  const ids = [
    new api.ObjectId(),
    new api.ObjectId(),
    new api.ObjectId(),
    new api.ObjectId(),
    new api.ObjectId(),
    new api.ObjectId(),
  ] as const
  await native.insertMany([
    { _id: ids[0], status: "paid", tags: ["sale", "sale"] },
    { _id: ids[1], status: "paid", tags: ["vip"] },
    { _id: ids[2], status: "paid", tags: [null] },
    { _id: ids[3], status: "paid", tags: [] },
    { _id: ids[4], status: "paid" },
    { _id: ids[5], status: "open", tags: ["sale"] },
    { _id: new api.ObjectId(), status: "paid", tags: null },
  ])

  const base = bound.aggregate().match({ status: "paid" })
  // @ts-expect-error invalid unwind path or options
  expect(() => bound.aggregate().unwind("$status")).toThrow(api.MongoShapeValidationError)
  // @ts-expect-error invalid unwind path or options
  expect(() => bound.aggregate().unwind("$tags.0")).toThrow(api.MongoShapeValidationError)
  // @ts-expect-error invalid unwind path or options
  expect(() => bound.aggregate().unwind("$groups")).toThrow(api.MongoShapeValidationError)
  expect(aggregateSpy).not.toHaveBeenCalled()
  const occurrences = base.unwind("$tags")
  const rows = await occurrences.toArray()
  expect(rows).toHaveLength(4)
  expect(rows.map((row) => row.tags).sort()).toStrictEqual([null, "sale", "sale", "vip"])
  const nativeRows = await native
    .aggregate([{ $match: { status: "paid" } }, { $unwind: "$tags" }])
    .toArray()
  expect(rows).toStrictEqual(nativeRows.map(({ _id, ...row }) => ({ id: _id, ...row })))
  const preserved = base.unwind("$tags", { preserveNullAndEmptyArrays: true })
  const preservedRows = await preserved.toArray()
  expect(await base.unwind("$tags", { preserveNullAndEmptyArrays: false }).toArray()).toStrictEqual(
    rows,
  )
  const makePreserveFlag = () => true
  expect(
    await base.unwind("$tags", { preserveNullAndEmptyArrays: makePreserveFlag() }).toArray(),
  ).toStrictEqual(preservedRows)
  expect(preservedRows).toHaveLength(7)
  expect(preservedRows.filter((row) => row.tags === null)).toHaveLength(2)
  expect(preservedRows.filter((row) => !Object.hasOwn(row, "tags"))).toHaveLength(2)
  const nativePreserved = await native
    .aggregate([
      { $match: { status: "paid" } },
      { $unwind: { path: "$tags", preserveNullAndEmptyArrays: true } },
    ])
    .toArray()
  expect(preservedRows).toStrictEqual(
    nativePreserved.map(({ _id, ...row }) => ({ id: _id, ...row })),
  )
  expect(
    await preserved
      .project({ id: 1, tags: 1 })
      .match({ tags: null })
      .group({ _id: "$tags", rows: { $count: {} } })
      .toArray(),
  ).toStrictEqual([{ _id: null, rows: 4 }])
  const noPreservedInput = await bound
    .aggregate()
    .match({ id: new api.ObjectId() })
    .unwind("$tags", { preserveNullAndEmptyArrays: true })
    .toArray()
  expect(noPreservedInput).toStrictEqual([])
  const mutableOptions = { preserveNullAndEmptyArrays: true }
  const capturedPreservation = base.unwind("$tags", mutableOptions)
  mutableOptions.preserveNullAndEmptyArrays = false
  expect(await capturedPreservation.toArray()).toStrictEqual(preservedRows)
  // @ts-expect-error invalid unwind path or options
  expect(() => base.unwind("$tags", { preserveNullAndEmptyArrays: undefined })).toThrow(
    api.MongoShapeValidationError,
  )
  // @ts-expect-error invalid unwind path or options
  expect(() => base.unwind("$tags", { preserveNullAndEmptyArrays: 1 })).toThrow(
    api.MongoShapeValidationError,
  )
  // @ts-expect-error invalid unwind path or options
  expect(() => base.unwind("$tags", { preserveNullAndEmptyArrays: true, extra: true })).toThrow(
    api.MongoShapeValidationError,
  )
  const hiddenExtraOptions = { preserveNullAndEmptyArrays: true }
  Object.defineProperty(hiddenExtraOptions, "extra", { value: true })
  expect(() => base.unwind("$tags", hiddenExtraOptions)).toThrow(api.MongoShapeValidationError)
  const accessorOptions = {}
  Object.defineProperty(accessorOptions, "preserveNullAndEmptyArrays", {
    get() {
      throw new Error("must not invoke option getters")
    },
  })
  expect(() => base.unwind("$tags", accessorOptions)).toThrow(api.MongoShapeValidationError)
  const emptyJoinDefinition = api.collection("unwind_empty_join_orders", {
    id: api.objectId("_id"),
    matches: api.array(api.object({ label: api.string() })),
  })
  const emptyJoinNative = database.collection("unwind_empty_join_orders")
  const emptyJoinId = new api.ObjectId()
  await emptyJoinNative.insertOne({ _id: emptyJoinId, matches: [] })
  const emptyJoinBound = api.mongoshape(database, {
    schema: { orders: emptyJoinDefinition },
  }).orders
  expect(
    await emptyJoinBound
      .aggregate()
      .unwind("$matches", { preserveNullAndEmptyArrays: true })
      .toArray(),
  ).toStrictEqual(
    await emptyJoinNative
      .aggregate([{ $unwind: { path: "$matches", preserveNullAndEmptyArrays: true } }])
      .map(({ _id, ...row }) => ({ id: _id, ...row }))
      .toArray(),
  )
  expect(
    await emptyJoinBound
      .aggregate()
      .unwind("$matches", { preserveNullAndEmptyArrays: true })
      .toArray(),
  ).toStrictEqual([{ id: emptyJoinId }])
  expect(await occurrences.toArray()).toStrictEqual(rows)
  const iterated = []
  for await (const row of occurrences) iterated.push(row)
  expect(iterated).toStrictEqual(rows)
  expect(await base.toArray()).toHaveLength(6)
  expect((await base.toArray()).find((row) => row.id.equals(ids[0]))!.tags).toStrictEqual([
    "sale",
    "sale",
  ])
  const groupedOccurrences = await base
    .unwind("$tags")
    .group({ _id: "$tags", rows: { $count: {} } })
    .toArray()
  expect(groupedOccurrences).toEqual(
    expect.arrayContaining([
      { _id: null, rows: 1 },
      { _id: "sale", rows: 2 },
      { _id: "vip", rows: 1 },
    ]),
  )
  const session = client.startSession()
  try {
    await expect(
      bound.aggregate({ session }).unwind("$tags").limit(1).toArray(),
    ).resolves.toHaveLength(1)
  } finally {
    await session.endSession()
  }
  let earlyRows = 0
  for await (const _row of occurrences) {
    earlyRows += 1
    break
  }
  expect(earlyRows).toBe(1)

  const addressRows = await bound
    .aggregate()
    .unwind("$addresses")
    .match({ "addresses.postalCode": "10558" })
    .toArray()
  expect(addressRows).toStrictEqual([])
  expect(capturedPipelines).toContainEqual([
    { $unwind: "$address_list" },
    { $match: { "address_list.postal_code": "10558" } },
  ])

  await native.insertOne({
    _id: new api.ObjectId(),
    status: "paid",
    address_list: [{ postal_code: "10558" }],
  })
  const mappedAddresses = await bound.aggregate().unwind("$addresses").toArray()
  expect(mappedAddresses.at(-1)).toMatchObject({ addresses: { postalCode: "10558" } })
  const copiedAddresses = await bound
    .aggregate()
    .project({ id: 0, destinations: "$addresses" })
    .unwind("$destinations")
    .match({ "destinations.postalCode": "10558" })
    .toArray()
  expect(copiedAddresses).toContainEqual({ destinations: { postalCode: "10558" } })
  expect(capturedPipelines.at(-1)).toStrictEqual([
    { $project: { _id: 0, destinations: "$address_list" } },
    { $unwind: "$destinations" },
    { $match: { "destinations.postal_code": "10558" } },
  ])
  await native.insertOne({ _id: new api.ObjectId(), status: "paid", tags: "legacy" })
  await expect(bound.aggregate().unwind("$tags").toArray()).rejects.toMatchObject({
    operation: "aggregate",
    phase: "result",
    path: "tags",
  })
  await native.insertOne({
    _id: new api.ObjectId(),
    status: "paid",
    address_list: [{ postal_code: 10558 }],
  })
  await expect(bound.aggregate().unwind("$addresses").toArray()).rejects.toMatchObject({
    phase: "result",
    path: "addresses.postalCode",
    storedPath: "address_list.postal_code",
  })
  aggregateSpy.mockRestore()
})

it("keeps filters, both unwind modes, combined accumulators and guarded writes consistent", async () => {
  const definition = api.collection("combined_contract_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.oneOf(["open", "paid"]),
    amount: api.number(),
    labels: api.array(api.string().nullable()).nullable().optional(),
    requiredLabels: api.array("required_labels", api.string()),
    shipping: api
      .object("shipping_address", {
        postalCode: api.string("postal_code"),
        flags: api.array("flags", api.string()),
        addresses: api
          .array("address_list", api.object({ postalCode: api.string("postal_code") }))
          .optional(),
      })
      .optional(),
  })
  const native = database.collection("combined_contract_orders")
  const bound = api.mongoshape(database, { schema: { orders: definition } }).orders
  const ids = [
    new api.ObjectId(),
    new api.ObjectId(),
    new api.ObjectId(),
    new api.ObjectId(),
    new api.ObjectId(),
  ] as const
  await native.insertMany([
    {
      _id: ids[0],
      customer_id: "c1",
      status: "paid",
      amount: 65,
      required_labels: [],
      shipping_address: { postal_code: "10558", flags: [] },
    },
    {
      _id: ids[1],
      customer_id: "c1",
      status: "paid",
      amount: 45,
      required_labels: ["paid", "paid"],
      shipping_address: {
        postal_code: "11527",
        flags: ["safe"],
        address_list: [{ postal_code: "10558" }],
      },
    },
    {
      _id: ids[2],
      customer_id: "c2",
      status: "open",
      amount: 10,
      required_labels: [],
      shipping_address: { postal_code: "10001", flags: [] },
      labels: null,
    },
    {
      _id: ids[3],
      customer_id: "c2",
      status: "open",
      amount: 20,
      required_labels: [],
      shipping_address: { postal_code: "10431", flags: [] },
      labels: [],
    },
    {
      _id: ids[4],
      customer_id: "c2",
      status: "open",
      amount: 30,
      required_labels: [],
      shipping_address: { postal_code: "10671", flags: [] },
      labels: [null, "sale", "sale"],
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c2",
      status: "open",
      amount: 40,
      required_labels: [],
      shipping_address: { postal_code: "10777", flags: [] },
    },
  ])

  const nullableElement = await bound.find({ labels: { $contains: null } }).toArray()
  expect(nullableElement.map(({ id }) => id)).toStrictEqual([ids[4]])
  const labels = await bound.aggregate().unwind("$labels").toArray()
  expect(labels.map(({ id, labels: label }) => [id, label])).toStrictEqual([
    [ids[4], null],
    [ids[4], "sale"],
    [ids[4], "sale"],
  ])
  const preserved = await bound
    .aggregate()
    .unwind("$labels", { preserveNullAndEmptyArrays: true })
    .toArray()
  expect(
    preserved.filter(({ id }) => ids.slice(0, 4).some((candidate) => candidate.equals(id))),
  ).toHaveLength(4)
  expect(preserved.find(({ id }) => id.equals(ids[2]))).toMatchObject({
    id: ids[2],
    labels: null,
  })
  expect(preserved.find(({ id }) => id.equals(ids[3]))).toStrictEqual({
    id: ids[3],
    customerId: "c2",
    status: "open",
    amount: 20,
    requiredLabels: [],
    shipping: { postalCode: "10431", flags: [] },
  })

  const grouped = await bound
    .aggregate()
    .group({
      _id: { customer: "$customerId", state: "$status" },
      low: { $min: "$amount" },
      high: { $max: "$amount" },
      mean: { $avg: "$amount" },
      total: { $sum: "$amount" },
      orders: { $count: {} },
    })
    .toArray()
  expect(
    grouped.toSorted((left, right) => left._id.customer.localeCompare(right._id.customer)),
  ).toStrictEqual([
    {
      _id: { customer: "c1", state: "paid" },
      low: 45,
      high: 65,
      mean: 55,
      total: 110,
      orders: 2,
    },
    {
      _id: { customer: "c2", state: "open" },
      low: 10,
      high: 40,
      mean: 25,
      total: 100,
      orders: 4,
    },
  ])
  const regrouped = await bound
    .aggregate()
    .group({
      _id: { customer: "$customerId", state: "$status" },
      low: { $min: "$amount" },
      high: { $max: "$amount" },
      mean: { $avg: "$amount" },
      total: { $sum: "$amount" },
      orders: { $count: {} },
    })
    .project({ _id: 0, state: "$_id.state", total: 1, orders: 1 })
    .match({ state: "paid" })
    .group({ _id: "$state", total: { $sum: "$total" }, orders: { $sum: "$orders" } })
    .toArray()
  expect(regrouped).toStrictEqual([{ _id: "paid", total: 110, orders: 2 }])

  await expect(
    bound.updateOne({ id: ids[1] }, { $push: { requiredLabels: "paid" } }),
  ).resolves.toMatchObject({ matchedCount: 1, modifiedCount: 1 })
  await expect(
    bound.updateOne({ id: ids[1] }, { $addToSet: { requiredLabels: "paid" } }),
  ).resolves.toMatchObject({ matchedCount: 1, modifiedCount: 0 })
  await expect(
    bound.updateOne({ id: ids[1] }, { $addToSet: { requiredLabels: "expedite" } }),
  ).resolves.toMatchObject({ matchedCount: 1, modifiedCount: 1 })
  expect((await native.findOne({ _id: ids[1] }))!.required_labels.toSorted()).toStrictEqual([
    "expedite",
    "paid",
    "paid",
    "paid",
  ])
  expect(
    (await bound.find({ requiredLabels: { $contains: "expedite" } }).toArray()).map(
      ({ requiredLabels }) => requiredLabels.toSorted(),
    ),
  ).toStrictEqual([["expedite", "paid", "paid", "paid"]])
  expect(
    (await bound.aggregate().unwind("$requiredLabels").toArray())
      .filter(({ id }) => id.equals(ids[1]))
      .map(({ requiredLabels }) => requiredLabels)
      .toSorted(),
  ).toStrictEqual(["expedite", "paid", "paid", "paid"])
  expect(
    (
      await bound
        .aggregate()
        .unwind("$requiredLabels", { preserveNullAndEmptyArrays: true })
        .toArray()
    )
      .filter(({ id }) => id.equals(ids[1]))
      .map(({ requiredLabels }) => requiredLabels)
      .toSorted(),
  ).toStrictEqual(["expedite", "paid", "paid", "paid"])
  await expect(
    // @ts-expect-error invalid array update or missing parent condition
    bound.updateOne({ id: ids[1] }, { $push: { labels: "x" } }),
  ).rejects.toBeInstanceOf(api.MongoShapeValidationError)

  const savedElementCondition = {
    "shipping.addresses": { $elemMatch: { postalCode: "10558" } },
  }
  const driverWrites: Parameters<typeof api.Collection.prototype.updateOne>[] = []
  const nativeUpdateOne = api.Collection.prototype.updateOne
  const updateSpy = vi.spyOn(api.Collection.prototype, "updateOne").mockImplementation(function (
    this: Collection,
    ...args
  ) {
    driverWrites.push(args)
    return nativeUpdateOne.apply(this, args)
  })
  await expect(
    // @ts-expect-error invalid array update or missing parent condition
    bound.updateOne(savedElementCondition, { $addToSet: { "shipping.flags": "urgent" } }),
  ).rejects.toMatchObject({ path: "shipping.flags", reason: "unsafeNestedUpdate" })
  await expect(
    bound.updateOne(
      { $or: [{ shipping: { $hasValue: true } }, { status: "paid" }], ...savedElementCondition },
      // @ts-expect-error invalid array update or missing parent condition
      { $addToSet: { "shipping.flags": "urgent" } },
    ),
  ).rejects.toMatchObject({ path: "shipping.flags", reason: "unsafeNestedUpdate" })
  expect(driverWrites).toHaveLength(0)
  expect((await native.findOne({ _id: ids[1] }))!.shipping_address.flags).toStrictEqual(["safe"])
  await bound.updateOne(
    { $and: [{ shipping: { $hasValue: true } }, savedElementCondition] },
    { $addToSet: { "shipping.flags": "urgent" } },
  )
  expect(driverWrites).toHaveLength(1)
  expect(driverWrites[0]![0]).toStrictEqual({
    $and: [
      { $and: [{}, { shipping_address: { $exists: true, $ne: null } }] },
      { "shipping_address.address_list": { $elemMatch: { postal_code: "10558" } } },
    ],
  })
  expect(driverWrites[0]![1]).toMatchObject({ $addToSet: { "shipping_address.flags": "urgent" } })
  expect((await native.findOne({ _id: ids[1] }))!.shipping_address.flags).toStrictEqual([
    "safe",
    "urgent",
  ])
  updateSpy.mockRestore()

  await native.deleteMany({})
})
