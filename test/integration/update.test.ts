import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { first, id } = useDatabase()

const makePartialUpdateFixture = async (name: string) => {
  let defaultCalls = 0
  const definition = api.collection(name, {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    decimalAmount: api.decimal128(),
    updatedAt: api.date("updated_at"),
    processedAt: api.date("processed_at").optional(),
    nullableAmount: api.number().nullable(),
    optionalAmount: api.number().optional(),
    status: api.oneOf(["open", "paid"]),
    note: api
      .string()
      .optional()
      .default(() => {
        defaultCalls++
        return "new"
      }),
    shipping: api.object({
      postalCode: api.string("postal_code"),
      revision: api.number(),
      label: api.string().optional(),
    }),
    maybeShipping: api.object({ label: api.string() }).nullable(),
    optionalShipping: api.object({ label: api.string() }).optional(),
    tags: api.array(api.string()),
    addresses: api.array(api.object({ postalCode: api.string("postal_code") })),
    nullableNote: api.string().nullable(),
  })
  const native = first.collection(name)
  const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  await native.insertMany(
    ids.map((_id, index) => ({
      _id,
      customer_id: `c${index}`,
      amount: 10 + index,
      decimalAmount: api.Decimal128.fromString("1.0"),
      updated_at: new Date("2025-01-01T00:00:00.000Z"),
      nullableAmount: 2,
      optionalAmount: 3,
      status: index === 0 ? "paid" : "open",
      note: "preserve",
      shipping: { postal_code: "10558", revision: 0, label: "remove", extra: "keep" },
      maybeShipping: null,
      tags: ["old"],
      addresses: [{ postal_code: "10558" }],
      nullableNote: "keep",
      untouched: "keep",
    })),
  )
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  return { bound, defaultCalls: () => defaultCalls, ids, native }
}

it("returns update counts for matching, already changed and missing documents", async () => {
  const { bound, ids } = await makePartialUpdateFixture("partial_update_counts")

  expect(await bound.updateOne({ customerId: "c1" }, { $set: { status: "paid" } })).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
  })
  expect(await bound.updateOne({ id: ids[0] }, { $set: { status: "paid" } })).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 0,
  })
  expect(
    await bound.updateOne({ id: new api.ObjectId() }, { $set: { status: "paid" } }),
  ).toStrictEqual({ matchedCount: 0, modifiedCount: 0 })
  expect(
    await bound.updateMany({}, { $set: { status: "paid" }, $inc: { amount: 1 } }),
  ).toStrictEqual({ matchedCount: 3, modifiedCount: 3 })
})

it("maps nested changes and replaces complete embedded and array values", async () => {
  const { bound, defaultCalls, ids, native } = await makePartialUpdateFixture(
    "partial_update_mapped_values",
  )
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
  const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")

  expect(
    await bound.updateOne({ id: ids[1] }, { $set: { "shipping.postalCode": "10001" } }),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(
    await bound.updateOne(
      { id: ids[1] },
      { $inc: { "shipping.revision": 1 }, $unset: { "shipping.label": 1 } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(
    await bound.updateOne(
      { id: ids[1] },
      {
        $set: {
          shipping: { postalCode: "10002", revision: 4 },
          tags: ["new", "sale"],
          addresses: [{ postalCode: "10001" }, { postalCode: "10002" }],
          nullableNote: null,
        },
      },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(await bound.updateOne({ id: ids[1] }, { $unset: { note: 1 } })).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
  })

  const saved = await native.findOne({ _id: ids[1] })
  expect(saved).toMatchObject({
    _id: ids[1],
    customer_id: "c1",
    amount: 11,
    status: "open",
    shipping: { postal_code: "10002", revision: 4 },
    tags: ["new", "sale"],
    addresses: [{ postal_code: "10001" }, { postal_code: "10002" }],
    nullableNote: null,
    untouched: "keep",
  })
  expect(saved).not.toHaveProperty("note")
  expect(updateOneSpy).toHaveBeenCalledTimes(4)
  expect(updateManySpy).not.toHaveBeenCalled()
  expect(defaultCalls()).toBe(0)
})

it("updates the first, every, and filtered matching array element", async () => {
  const { bound, ids, native } = await makePartialUpdateFixture("partial_update_positional")
  await native.updateOne(
    { _id: ids[0] },
    {
      $set: {
        addresses: [{ postal_code: "10001" }, { postal_code: "10001" }, { postal_code: "10002" }],
      },
    },
  )
  await bound.updateOne(
    { id: ids[0], addresses: { $elemMatch: { postalCode: "10001" } } },
    { $set: { "addresses.$.postalCode": "first" } },
  )
  expect((await native.findOne({ _id: ids[0] }))?.addresses).toStrictEqual([
    { postal_code: "first" },
    { postal_code: "10001" },
    { postal_code: "10002" },
  ])
  await bound.updateOne(
    { id: ids[0] },
    { $set: { "addresses.$[target].postalCode": "filtered" } },
    { arrayFilters: [{ "target.postalCode": { $in: ["first", "10001"] } }] },
  )
  expect((await native.findOne({ _id: ids[0] }))?.addresses).toStrictEqual([
    { postal_code: "filtered" },
    { postal_code: "filtered" },
    { postal_code: "10002" },
  ])
  await bound.updateOne({ id: ids[0] }, { $set: { "addresses.$[].postalCode": "all" } })
  expect((await native.findOne({ _id: ids[0] }))?.addresses).toStrictEqual([
    { postal_code: "all" },
    { postal_code: "all" },
    { postal_code: "all" },
  ])
})

it("rejects invalid push targets and operands before driver work", async () => {
  const { bound } = await makePartialUpdateFixture("partial_update_push_invalid")
  const choiceDefinition = api.collection("partial_update_push_choices", {
    id: api.objectId("_id"),
    tags: api.array(api.oneOf(["open", "paid"])),
  })
  const choiceNative = first.collection("partial_update_push_choices")
  const choiceId = new api.ObjectId()
  await choiceNative.insertOne({ _id: choiceId, tags: ["open"] })
  const choiceBound = api.mongoshape(first, { schema: { orders: choiceDefinition } }).orders
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
  const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")
  for (const [filter, update] of [
    [{ amount: 10 }, { $push: { amount: 1 } }],
    [{ amount: 10 }, { $push: { tags: 1 } }],
    [{ amount: 10 }, { $push: { tags: "paid" }, $set: { tags: ["paid"] } }],
    [{ amount: 10 }, { $push: {} }],
  ]) {
    // @ts-expect-error invalid update input
    await expect(bound.updateOne(filter, update)).rejects.toBeInstanceOf(
      api.MongoShapeValidationError,
    )
  }
  await expect(
    // @ts-expect-error invalid update input
    choiceBound.updateOne({ id: choiceId }, { $push: { tags: "other" } }),
  ).rejects.toBeInstanceOf(api.MongoShapeValidationError)
  const hiddenTarget = { tags: "paid" }
  Object.defineProperty(hiddenTarget, "hidden", { enumerable: false, value: "extra" })
  await expect(bound.updateMany({}, { $push: hiddenTarget })).rejects.toBeInstanceOf(
    api.MongoShapeValidationError,
  )
  expect(updateOneSpy).not.toHaveBeenCalled()
  expect(updateManySpy).not.toHaveBeenCalled()
})

it("adds batches of embedded values and pulls matching mapped elements", async () => {
  let defaultCalls = 0
  const definition = api.collection("partial_update_array_mutations", {
    id: api.objectId("_id"),
    addresses: api.array(
      "address_list",
      api.object({
        postalCode: api.string("postal_code"),
        label: api
          .string()
          .optional()
          .default(() => {
            defaultCalls++
            return "new"
          }),
      }),
    ),
    tags: api.array(api.string().nullable()),
    nullableAddresses: api.array(api.object({ postalCode: api.string("postal_code") }).nullable()),
  })
  const native = first.collection("partial_update_array_mutations")
  const id = new api.ObjectId()
  await native.insertOne({
    _id: id,
    address_list: [{ postal_code: "10558" }],
    tags: ["old", "old", null],
    nullableAddresses: [null, { postal_code: "20558" }],
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

  await bound.updateOne(
    { id },
    { $push: { addresses: { $each: [{ postalCode: "11527" }, { postalCode: "17564" }] } } },
  )
  await bound.updateOne({ id }, { $addToSet: { addresses: { postalCode: "13564" } } })
  await bound.updateOne({ id }, { $addToSet: { tags: { $each: [null, "new"] } } })
  await bound.updateOne({ id }, { $push: { tags: "old" } })
  await bound.updateOne({ id }, { $addToSet: { tags: "old" } })
  await bound.updateOne({ id }, { $push: { nullableAddresses: null } })
  await bound.updateOne({ id }, { $pull: { nullableAddresses: null } })
  await bound.updateOne(
    { id },
    { $pull: { addresses: { postalCode: { $in: ["10558", "17564"] } } } },
  )

  const updated = (await native.findOne({ _id: id }))!
  expect(updated).toMatchObject({
    address_list: [{ postal_code: "11527" }, { postal_code: "13564" }],
    nullableAddresses: [{ postal_code: "20558" }],
  })
  expect(updated.tags).toHaveLength(5)
  expect(updated.tags.filter((tag: unknown) => tag === "old")).toHaveLength(3)
  expect(updated.tags.filter((tag: unknown) => tag === null)).toHaveLength(1)
  expect(updated.tags.filter((tag: unknown) => tag === "new")).toHaveLength(1)
  expect(defaultCalls).toBe(0)
  expect(updateOneSpy).toHaveBeenCalledTimes(8)
  await expect(
    bound.updateOne(
      { id },
      // @ts-expect-error Embedded update values must satisfy required child types.
      { $push: { addresses: { $each: [{ postalCode: 2 }] } } },
    ),
  ).rejects.toMatchObject({ reason: "typeMismatch" })
  expect(updateOneSpy).toHaveBeenCalledTimes(8)
})

it("increments required numeric fields with the matching numeric value type", async () => {
  const { bound, ids, native } = await makePartialUpdateFixture("partial_update_numeric_types")
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

  expect(
    await bound.updateOne(
      { id: ids[1] },
      { $inc: { decimalAmount: api.Decimal128.fromString("1.5") } },
    ),
  ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect((await native.findOne({ _id: ids[1] }))!.decimalAmount.toString()).toBe("2.5")

  updateOneSpy.mockClear()
  for (const update of [
    { $inc: { decimalAmount: 1 } },
    { $inc: { nullableAmount: 1 } },
    { $inc: { optionalAmount: 1 } },
  ])
    // @ts-expect-error invalid update input
    await expect(bound.updateOne({ id: ids[1] }, update)).rejects.toBeInstanceOf(
      api.MongoShapeValidationError,
    )
  expect(updateOneSpy).not.toHaveBeenCalled()
})

it("applies numeric, comparison and current date updates without insert defaults", async () => {
  const { bound, defaultCalls, ids, native } = await makePartialUpdateFixture(
    "partial_update_scalar_operators",
  )
  const oldDate = new Date("2025-01-01T00:00:00.000Z")
  await expect(
    bound.updateOne(
      { id: ids[1] },
      {
        $mul: { amount: 3, decimalAmount: api.Decimal128.fromString("2") },
        $min: { optionalAmount: 2, updatedAt: new Date("2024-01-01T00:00:00.000Z") },
        $max: { status: "paid" },
        $currentDate: { processedAt: true },
      },
    ),
  ).resolves.toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  const saved = await native.findOne({ _id: ids[1] })
  expect(saved).toMatchObject({
    amount: 33,
    decimalAmount: api.Decimal128.fromString("2.0"),
    optionalAmount: 2,
    status: "paid",
  })
  expect(saved!.updated_at.getTime()).toBe(
    Math.min(oldDate.getTime(), Date.parse("2024-01-01T00:00:00.000Z")),
  )
  expect(saved!.processed_at).toBeInstanceOf(Date)
  expect(defaultCalls()).toBe(0)
})

it("updates a selected field while preserving a malformed unrelated stored field", async () => {
  const definition = api.collection("partial_update_legacy", {
    id: api.objectId("_id"),
    status: api.oneOf(["open", "paid"]),
    amount: api.number(),
  })
  const native = first.collection("partial_update_legacy")
  const malformedId = new api.ObjectId()
  await native.insertOne({ _id: malformedId, status: "open", amount: "45" })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const findOneSpy = vi.spyOn(api.Collection.prototype, "findOne")
  const findSpy = vi.spyOn(api.Collection.prototype, "find")

  expect(await bound.updateOne({ id: malformedId }, { $set: { status: "paid" } })).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
  })
  expect(findOneSpy).not.toHaveBeenCalled()
  expect(findSpy).not.toHaveBeenCalled()
  expect(await native.findOne({ _id: malformedId })).toMatchObject({
    status: "paid",
    amount: "45",
  })
  expect(await bound.findOne({ id: malformedId }, { projection: { status: 1 } })).toMatchObject({
    status: "paid",
  })
})

it.each([
  {
    name: "empty update",
    update: () => ({}),
    reason: "emptyUpdate",
    path: "update",
  },
  {
    name: "nullable nested parent",
    update: () => ({ $set: { "maybeShipping.label": "x" } }),
    reason: "unsafeNestedUpdate",
    path: "maybeShipping.label",
  },
  {
    name: "optional nested parent",
    update: () => ({ $set: { "optionalShipping.label": "x" } }),
    reason: "unsafeNestedUpdate",
    path: "optionalShipping.label",
  },
  {
    name: "array element path",
    update: () => ({ $set: { "tags.0": "x" } }),
    reason: "unsupportedUpdatePath",
    path: "update.$set.tags.0",
  },
  {
    name: "root ID",
    update: () => ({ $set: { id: new api.ObjectId() } }),
    reason: "immutableField",
    path: "id",
  },
  {
    name: "required unset",
    update: () => ({ $unset: { customerId: 1 } }),
    reason: "unsupportedUnset",
    path: "customerId",
  },
  {
    name: "nonnumeric increment",
    update: () => ({ $inc: { status: 1 } }),
    reason: "unsupportedIncrement",
    path: "status",
  },
  {
    name: "explicit undefined",
    update: () => ({ $set: { amount: undefined } }),
    reason: "typeMismatch",
    path: "amount",
  },
  {
    name: "mapped nested type mismatch",
    update: () => ({ $set: { "shipping.postalCode": 42 } }),
    reason: "typeMismatch",
    path: "shipping.postalCode",
  },
  {
    name: "overlapping parent and child paths",
    update: () => ({
      $set: { shipping: { postalCode: "x", revision: 1 }, "shipping.postalCode": "y" },
    }),
    reason: "overlappingPath",
    path: "shipping.postalCode",
  },
  {
    name: "hidden stored key in embedded value",
    update: () => ({
      $set: { shipping: { postalCode: "x", revision: 1, postal_code: "hidden" } },
    }),
    reason: "unknownField",
    path: "shipping.postal_code",
  },
  {
    name: "hidden stored key in array document",
    update: () => ({ $set: { addresses: [{ postalCode: "x", postal_code: "hidden" }] } }),
    reason: "unknownField",
    path: "addresses.0.postal_code",
  },
  {
    name: "incomplete embedded value",
    update: () => ({ $set: { shipping: { postalCode: "x" } } }),
    reason: "missingField",
    path: "shipping.revision",
  },
  {
    name: "repeated path across operators",
    update: () => ({ $set: { "shipping.revision": 2 }, $inc: { "shipping.revision": 1 } }),
    reason: "overlappingPath",
    path: "shipping.revision",
  },
])("rejects $name before the driver call", async ({ update, reason, path }) => {
  const { bound } = await makePartialUpdateFixture("partial_update_invalid")
  const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

  // @ts-expect-error invalid update input
  const error = await validationError(bound.updateOne({ customerId: "c1" }, update()))
  expect(error).toMatchObject({ operation: "updateOne", phase: "input", reason, path })
  expect(updateOneSpy).not.toHaveBeenCalled()
})

it("maps nested update errors to application and stored field paths", async () => {
  const { bound } = await makePartialUpdateFixture("partial_update_error_paths")
  const error = await validationError(
    // @ts-expect-error invalid update input
    bound.updateOne({ id }, { $set: { "shipping.postalCode": 42 } }),
  )

  expect(error).toMatchObject({
    operation: "updateOne",
    phase: "input",
    path: "shipping.postalCode",
    storedPath: "shipping.postal_code",
    reason: "typeMismatch",
    expected: "string",
    actual: "number",
  })
})
