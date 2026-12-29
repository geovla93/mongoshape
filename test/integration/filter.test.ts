import { it, expect, beforeEach, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, spyOnFindOne } from "../helpers/database.ts"

let findOne: ReturnType<typeof spyOnFindOne>
beforeEach(() => {
  findOne = spyOnFindOne()
})
const { first, commands } = useDatabase()

it("maps reusable scalar filters, preserves lazy captures and agrees with direct driver results", async () => {
  const definition = api.collection("scalar_filters", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]),
    note: api.string().nullable(),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const docs = [
    { _id: new api.ObjectId(), customer_id: "c1", amount: 10, status: "open", note: null },
    { _id: new api.ObjectId(), customer_id: "c1", amount: 30, status: "paid", note: "gift" },
    { _id: new api.ObjectId(), customer_id: "c2", amount: 70, status: "paid", note: null },
  ]
  await first.collection("scalar_filters").insertMany(docs)
  const byCustomer = (customerId: string) => ({ customerId })
  const paid = () => ({ status: { $eq: "paid" } }) as const
  const query = { $and: [byCustomer("c1"), { amount: { $gte: 20, $lt: 40 } }, paid()] } as const
  const lazy = bound.find(query)
  query.$and[0].customerId = "c2"
  const actual = await lazy.toArray()
  expect(actual.map((row) => row.id)).toEqual([docs[1]!._id])
  const mappedCommand = commands
    .filter((event) => event.commandName === "find" && event.command.find === "scalar_filters")
    .at(-1)
  expect(mappedCommand!.command.filter).toMatchObject({
    $and: [{ customer_id: "c1" }, { amount: { $gte: 20, $lt: 40 } }, { status: { $eq: "paid" } }],
  })
  const direct = await first
    .collection("scalar_filters")
    .find({
      $and: [{ customer_id: "c1" }, { amount: { $gte: 20, $lt: 40 } }, { status: { $eq: "paid" } }],
    })
    .toArray()
  expect(actual.map((row) => row.id)).toEqual(direct.map((row) => row._id))
  expect((await bound.findOne({ customerId: "c2", status: "paid" }))!.id).toEqual(docs[2]!._id)
  expect(await bound.find({ status: { $in: ["open", "paid"] } }).toArray()).toHaveLength(3)
  expect(await bound.find({ status: { $nin: ["open"] } }).toArray()).toHaveLength(2)
  expect(await bound.find({ note: { $exists: true } }).toArray()).toHaveLength(3)
  expect(await bound.find({ customerId: { $gt: "c1" } }).toArray()).toHaveLength(1)
  expect(await bound.find({ status: { $gte: "paid" } }).toArray()).toHaveLength(2)
  expect(await bound.find({}).toArray()).toHaveLength(3)
  const orResult = await bound
    .find({ $or: [{ customerId: "c2" }, { amount: { $lte: 10 } }] })
    .toArray()
  expect(orResult).toHaveLength(2)
  const orCommand = commands
    .filter((event) => event.commandName === "find" && event.command.find === "scalar_filters")
    .at(-1)
  expect(orCommand!.command.filter).toStrictEqual({
    $or: [{ customer_id: "c2" }, { amount: { $lte: 10 } }],
  })
  const directOrResult = await first
    .collection("scalar_filters")
    .find({ $or: [{ customer_id: "c2" }, { amount: { $lte: 10 } }] })
    .toArray()
  expect(orResult.map((row) => row.id.toHexString()).sort()).toEqual(
    directOrResult.map((row) => row._id.toHexString()).sort(),
  )
  const nested = await bound
    .find({
      $and: [{ status: "paid" }, { $or: [{ customerId: "c1" }, { amount: { $gte: 70 } }] }],
    })
    .toArray()
  const nestedCommand = commands
    .filter((event) => event.commandName === "find" && event.command.find === "scalar_filters")
    .at(-1)
  expect(nestedCommand!.command.filter).toStrictEqual({
    $and: [{ status: "paid" }, { $or: [{ customer_id: "c1" }, { amount: { $gte: 70 } }] }],
  })
  const nestedDirect = await first
    .collection("scalar_filters")
    .find({
      $and: [{ status: "paid" }, { $or: [{ customer_id: "c1" }, { amount: { $gte: 70 } }] }],
    })
    .toArray()
  expect(nested.map((row) => row.id.toHexString()).sort()).toEqual(
    nestedDirect.map((row) => row._id.toHexString()).sort(),
  )

  const reusable = { customerId: "c3" }
  const captured = bound.find(reusable)
  reusable.customerId = "c1"
  const freshId = new api.ObjectId()
  await first
    .collection("scalar_filters")
    .insertOne({ _id: freshId, customer_id: "c3", amount: 5, status: "open", note: null })
  expect((await captured.toArray()).map((row) => row.id)).toEqual([freshId])
  expect((await captured.toArray()).map((row) => row.id)).toEqual([freshId])

  const regexFilter = { customerId: { $regex: "^C2$", $options: "i" } }
  const capturedRegexFind = bound.find(regexFilter)
  const capturedRegexAggregate = bound.aggregate().match(regexFilter)
  regexFilter.customerId.$regex = "^C1$"
  expect((await capturedRegexFind.toArray()).map((row) => row.id)).toEqual([docs[2]!._id])
  expect((await capturedRegexFind.toArray()).map((row) => row.id)).toEqual([docs[2]!._id])
  const aggregateMatch = await capturedRegexAggregate.toArray()
  expect(aggregateMatch.map((row) => row.id)).toEqual([docs[2]!._id])
  await bound.updateOne({ customerId: { $regex: "^c2$", $options: "i" } }, { $inc: { amount: 1 } })
  const mappedUpdate = commands
    .filter((event) => event.commandName === "update" && event.command.update === "scalar_filters")
    .at(-1)
  expect(mappedUpdate!.command.updates[0]!.q).toStrictEqual({
    customer_id: { $regex: "^c2$", $options: "i" },
  })
})

it("rejects malformed or hidden scalar conditions synchronously before driver activity", async () => {
  const definition = api.collection("invalid_scalar_filters", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.oneOf(["open", "paid"]),
    amount: api.number(),
    note: api.string().nullable(),
    enabled: api.boolean(),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const findSpy = vi.spyOn(api.Collection.prototype, "find")
  const invalid = [
    [{ status: "pending" }, "status", undefined],
    [{ customerId: "c1", statuz: "paid" }, "statuz", undefined],
    [{ status: /paid/ }, "status", undefined],
    [{ enabled: { constructor: true } }, "enabled.constructor", undefined],
    [{ enabled: { toString: true } }, "enabled.toString", undefined],
    [{ amount: { $in: [1, "two"] } }, "amount.$in.1", undefined],
    [{ $and: [] }, "$and", undefined],
    [{ $or: [] }, "$or", undefined],
    [{ $or: [{ amount: { $gt: 1 } }, { statuz: "paid" }] }, "$or.1.statuz", undefined],
    [
      {
        $and: [
          { customerId: "c1" },
          { $or: [{ customerId: "c2" }, { customerId: { $in: ["c2"], $bad: true } }] },
        ],
      },
      "$and.1.$or.1.customerId.$bad",
      "$and.1.$or.1.customer_id.$bad",
    ],
    [{ note: { $in: [null] } }, "note.$in.0", undefined],
    [{ customerId: { $nin: ["c1", 4] } }, "customerId.$nin.1", "customer_id.$nin.1"],
    [{ customer_id: "c1" }, "customer_id", undefined],
  ]
  for (const [filter, path, storedPath] of invalid) {
    let error
    expect(() => {
      // @ts-expect-error malformed filter
      bound.find(filter)
    }).toThrow(
      expect.objectContaining({
        operation: "find",
        phase: "input",
        path,
        ...(storedPath === undefined ? {} : { storedPath }),
      }),
    )
    try {
      // @ts-expect-error malformed filter
      bound.find(filter)
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(api.MongoShapeValidationError)
  }
  expect(findSpy).not.toHaveBeenCalled()
  findSpy.mockRestore()

  const invalidBeforeAccessor = { amount: "bad" }
  Object.defineProperty(invalidBeforeAccessor, "statuz", {
    get() {
      throw new Error("must not run")
    },
  })
  const invalidOperatorBeforeAccessor = { amount: { $in: [1, "bad"] } }
  Object.defineProperty(invalidOperatorBeforeAccessor.amount, "$bad", {
    get() {
      throw new Error("must not run")
    },
  })
  const firstFailures = [
    [invalidBeforeAccessor, "amount"],
    [invalidOperatorBeforeAccessor, "amount.$in.1"],
  ]
  const bothReadFindSpy = vi.spyOn(api.Collection.prototype, "find")
  findOne.mockClear()
  for (const [filter, path] of firstFailures) {
    // @ts-expect-error malformed filter
    expect(() => bound.find(filter)).toThrow(
      expect.objectContaining({ operation: "find", phase: "input", path }),
    )
    // @ts-expect-error malformed filter
    await expect(bound.findOne(filter)).rejects.toMatchObject({
      operation: "findOne",
      phase: "input",
      path,
    })
  }
  expect(bothReadFindSpy).not.toHaveBeenCalled()
  expect(findOne).not.toHaveBeenCalled()
  bothReadFindSpy.mockRestore()

  const literalName = api.collection("literal_filter_name", {
    id: api.objectId("_id"),
    customer_id: api.string(),
  })
  const literalBound = api.mongoshape(first, { schema: { orders: literalName } }).orders
  expect(() => literalBound.find({ customer_id: "c1" })).not.toThrow()

  const alternate = api.collection("alternate_scalar_mapping", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    customer_id: api.string("legacy_id"),
  })
  const alternateBound = api.mongoshape(first, { schema: { orders: alternate } }).orders
  const alternateId = new api.ObjectId()
  await first
    .collection("alternate_scalar_mapping")
    .insertOne({ _id: alternateId, customer_id: "current", legacy_id: "legacy" })
  expect(
    await alternateBound.findOne({ customerId: "current", customer_id: "legacy" }),
  ).toMatchObject({
    id: alternateId,
    customerId: "current",
    customer_id: "legacy",
  })
})

it("validates own filter data for both reads and maps nullable equality operators", async () => {
  const definition = api.collection("hidden_scalar_filters", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    note: api.string().nullable(),
    details: api.object({ label: api.string() }).optional(),
    tags: api.array(api.string()).optional(),
    placedAt: api.date().optional(),
    price: api.decimal128().optional(),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const rows = [
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      amount: 1,
      note: null,
      placedAt: new Date("2026-01-01"),
      price: api.Decimal128.fromString("1.5"),
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c2",
      amount: 2,
      note: "gift",
      placedAt: new Date("2026-02-01"),
      price: api.Decimal128.fromString("2.5"),
    },
  ]
  await first.collection("hidden_scalar_filters").insertMany(rows)

  expect(await bound.find({ note: null }).toArray()).toHaveLength(1)
  expect(await bound.find({ note: { $eq: null } }).toArray()).toHaveLength(1)
  expect(await bound.findOne({ note: { $ne: null } })).toMatchObject({ customerId: "c2" })
  expect(await bound.findOne({ note: null })).toMatchObject({ customerId: "c1" })
  expect(await bound.findOne({ note: { $eq: null } })).toMatchObject({ customerId: "c1" })
  expect(await bound.findOne({ note: { $exists: false } })).toBeNull()
  expect(
    await bound
      .find({ customerId: { $in: ["c1"] }, $and: [{ note: { $exists: true } }] })
      .toArray(),
  ).toHaveLength(1)
  expect(
    await bound.find({ details: { $exists: false }, tags: { $exists: false } }).toArray(),
  ).toHaveLength(2)
  expect(await bound.find({ amount: { $in: [] } }).toArray()).toHaveLength(0)
  expect(await bound.find({ amount: { $nin: [] } }).toArray()).toHaveLength(2)
  expect(await bound.find({ note: { $exists: false } }).toArray()).toHaveLength(0)
  const bsonMatches = await bound
    .find({
      placedAt: { $gte: new Date("2026-02-01") },
      price: { $gt: api.Decimal128.fromString("2") },
    })
    .toArray()
  expect(bsonMatches.map((row) => row.id)).toEqual([rows[1]!._id])
  const bsonCommand = commands
    .filter(
      (event) => event.commandName === "find" && event.command.find === "hidden_scalar_filters",
    )
    .at(-1)
  expect(bsonCommand!.command.filter).toStrictEqual({
    placedAt: { $gte: new Date("2026-02-01") },
    price: { $gt: api.Decimal128.fromString("2") },
  })
  const bsonDirect = await first
    .collection("hidden_scalar_filters")
    .find({
      placedAt: { $gte: new Date("2026-02-01") },
      price: { $gt: api.Decimal128.fromString("2") },
    })
    .toArray()
  expect(bsonMatches.map((row) => row.id)).toEqual(bsonDirect.map((row) => row._id))
  const hiddenKey = Symbol("hidden")
  const hiddenTop = { note: "gift" }
  Object.defineProperty(hiddenTop, hiddenKey, { value: true })
  const hiddenOperator = { note: { $eq: "gift" } }
  Object.defineProperty(hiddenOperator.note, "$regex", { value: "gift" })
  const hiddenBranch = { $or: [{ customerId: "c1" }, { amount: 2 }] }
  Object.defineProperty(hiddenBranch.$or[1], "statuz", { value: "paid" })
  const invalid = [
    [hiddenTop, "filter", undefined],
    [hiddenOperator, "note.$regex", undefined],
    [hiddenBranch, "$or.1.statuz", undefined],
  ]
  const findSpy = vi.spyOn(api.Collection.prototype, "find")
  findOne.mockClear()
  for (const [filter, path, storedPath] of invalid) {
    // @ts-expect-error malformed filter
    expect(() => bound.find(filter)).toThrow(
      expect.objectContaining({
        operation: "find",
        phase: "input",
        path,
        ...(storedPath === undefined ? {} : { storedPath }),
      }),
    )
    // @ts-expect-error malformed filter
    await expect(bound.findOne(filter)).rejects.toMatchObject({
      operation: "findOne",
      phase: "input",
      path,
      ...(storedPath === undefined ? {} : { storedPath }),
    })
  }
  // @ts-expect-error malformed filter
  await expect(bound.findOne({ amount: { $eq: null } })).rejects.toMatchObject({
    path: "amount.$eq",
    phase: "input",
  })
  // @ts-expect-error malformed filter
  expect(() => bound.find({ amount: { $ne: null } })).toThrow(
    expect.objectContaining({ path: "amount.$ne", phase: "input" }),
  )
  // @ts-expect-error malformed filter
  expect(() => bound.find({ details: { $eq: { label: "x" } } })).toThrow(
    expect.objectContaining({ path: "details", phase: "input" }),
  )
  expect(findSpy).not.toHaveBeenCalled()
  expect(findOne).not.toHaveBeenCalled()
})

it("keeps optional embedded presence and null checks precise in logical filters", async () => {
  const definition = api.collection("optional_embedded_filters", {
    id: api.objectId("_id"),
    address: api.object("address_doc", { postalCode: api.string("postal_code") }).optional(),
    nullableAddress: api
      .object("nullable_address", { postalCode: api.string("postal_code") })
      .nullable()
      .optional(),
  })
  const bound = api.mongoshape(first, {
    schema: { optionalEmbeddedFilters: definition },
  }).optionalEmbeddedFilters
  const ids = await Promise.all([
    bound.insertOne({}),
    bound.insertOne({ nullableAddress: null }),
    bound.insertOne({ address: { postalCode: "10558" }, nullableAddress: { postalCode: "10558" } }),
  ])
  expect(
    (await bound.find({ address: { $hasValue: true } }).toArray()).map((row) => row.id),
  ).toEqual([ids[2]])
  expect(
    (await bound.find({ nullableAddress: { $not: { $hasValue: true } } }).toArray())
      .map((row) => row.id)
      .sort(),
  ).toEqual([ids[0], ids[1]].sort())
  expect(
    (await bound.find({ nullableAddress: { $not: { $ne: null } } }).toArray())
      .map((row) => row.id)
      .sort(),
  ).toEqual([ids[0], ids[1]].sort())
  expect(
    (await bound.find({ nullableAddress: { $not: { $eq: null } } }).toArray()).map((row) => row.id),
  ).toEqual([ids[2]])
  expect(
    (await bound.find({ nullableAddress: { $not: { $isNull: true } } }).toArray())
      .map((row) => row.id)
      .sort(),
  ).toEqual([ids[0], ids[2]].sort())
  expect(
    (await bound.find({ nullableAddress: { $not: { $hasValue: true, $isNull: true } } }).toArray())
      .map((row) => row.id)
      .sort(),
  ).toEqual([...ids].sort())
  expect(
    (await bound.find({ nullableAddress: { $ne: null } }).toArray()).map((row) => row.id),
  ).toEqual([ids[2]])
  expect(
    (await bound.find({ $or: [{ address: { $hasValue: true } }, { id: ids[0] }] }).toArray())
      .map((row) => row.id)
      .sort(),
  ).toEqual([ids[0], ids[2]].sort())

  await expect(
    bound.updateOne({ nullableAddress: { $not: { $hasValue: true } } }, {
      $set: { "nullableAddress.postalCode": "10558" },
    } as never),
  ).rejects.toMatchObject({ operation: "updateOne", reason: "unsafeNestedUpdate" })

  const findSpy = vi.spyOn(api.Collection.prototype, "find")
  const accessorFilter = {}
  Object.defineProperty(accessorFilter, "address.postalCode", {
    get() {
      throw new Error("must not invoke filter getters")
    },
  })
  expect(() => bound.find(accessorFilter)).toThrow(
    expect.objectContaining({
      path: "address.postalCode",
      storedPath: "address_doc.postal_code",
      reason: "invalidFilter",
    }),
  )
  const unknownAccessor = {}
  Object.defineProperty(unknownAccessor, "address.postal_code", {
    get() {
      throw new Error("must not run")
    },
  })
  let unknownError
  try {
    bound.find(unknownAccessor)
  } catch (error) {
    unknownError = error
  }
  expect(unknownError).toMatchObject({ path: "address.postal_code", reason: "invalidFilter" })
  expect(unknownError).not.toHaveProperty("storedPath")
  // @ts-expect-error Non-nullable optional embedded parents do not accept null operators.
  expect(() => bound.find({ address: { $ne: null } })).toThrow(
    expect.objectContaining({ path: "address", reason: "unsupportedFilter" }),
  )
  expect(findSpy).not.toHaveBeenCalled()
})

it("matches ObjectId ranges, regexes, negation, and nor across paged reads and pipeline matches", async () => {
  const definition = api.collection("scalar_filter_edges", {
    id: api.objectId("_id"),
    label: api.string(),
    status: api.oneOf(["open", "paid"]),
    note: api.string().nullable().optional(),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const ids = [
    new api.ObjectId("000000000000000000000101"),
    new api.ObjectId("000000000000000000000102"),
    new api.ObjectId("000000000000000000000103"),
    new api.ObjectId("000000000000000000000104"),
  ]
  await first.collection("scalar_filter_edges").insertMany([
    { _id: ids[0]!, label: "alpha", status: "open", note: null },
    { _id: ids[1]!, label: "Alpha beta", status: "paid" },
    { _id: ids[2]!, label: "beta", status: "open", note: "gift" },
    { _id: ids[3]!, label: "ALPHA", status: "paid", note: "gift" },
  ])

  const range = { id: { $gt: ids[1]! } } as const
  const ranged = await bound.find(range, { sort: { id: 1 }, limit: 2 }).toArray()
  expect(ranged.map((row) => row.id)).toEqual([ids[2], ids[3]])
  expect(await bound.find({ label: { $regex: "^alpha", $options: "i" } }).toArray()).toHaveLength(3)
  expect(await bound.find({ status: { $regex: "^op" } }).toArray()).toHaveLength(2)
  expect(
    await bound.find({ label: { $not: { $regex: "^alpha", $options: "i" } } }).toArray(),
  ).toMatchObject([{ id: ids[2] }])
  expect(await bound.find({ note: { $not: { $eq: null } } }).toArray()).toHaveLength(2)
  expect(await bound.find({ note: { $not: { $isNull: true } } }).toArray()).toHaveLength(3)
  expect(await bound.find({ $nor: [{ note: null }] }).toArray()).toHaveLength(2)

  const pipelineRows = await bound
    .aggregate()
    .match({ $nor: [{ label: { $regex: "^alpha", $options: "i" } }] })
    .toArray()
  expect(pipelineRows.map((row) => row.id)).toEqual([ids[2]])
})
