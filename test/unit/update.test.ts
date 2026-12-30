import { expect, it, vi } from "vitest"
import { Decimal128, ObjectId, UUID } from "mongodb"
import {
  array,
  collection,
  decimal128,
  mongoshape,
  number,
  object,
  objectId,
  oneOf,
  string,
  uuid,
} from "../../src/index.ts"
import { driverDb } from "../helpers/driver.ts"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number("total_amount"),
})

it("maps both sides of a partial update without reading the document", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders } }).orders
  await expect(
    bound.updateOne({ customerId: "c1" }, { $inc: { amount: 5 } }),
  ).resolves.toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(updateOne).toHaveBeenCalledExactlyOnceWith(
    { customer_id: "c1" },
    { $inc: { total_amount: 5 } },
  )
})

it("replaces a complete document with mapped fields and forwards driver options", async () => {
  const replaceOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 1,
    modifiedCount: 1,
    upsertedCount: 0,
    upsertedId: null,
  })
  const bound = mongoshape(driverDb({ replaceOne }), { schema: { orders } }).orders
  await expect(
    bound.replaceOne({ customerId: "c1" }, { customerId: "c1", amount: 25 }, { maxTimeMS: 500 }),
  ).resolves.toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(replaceOne).toHaveBeenCalledExactlyOnceWith(
    { customer_id: "c1" },
    { customer_id: "c1", total_amount: 25 },
    { maxTimeMS: 500 },
  )
})

it("rejects incomplete replacements and replacement upserts without an ID equality", async () => {
  const replaceOne = vi.fn()
  const replacementShape = collection("replacement_orders", {
    id: string("_id"),
    customerId: string("customer_id"),
    amount: number(),
    address: object("shipping_address", { city: string(), note: string().optional() }),
  })
  const bound = mongoshape(driverDb({ replaceOne }), {
    schema: { replacementShape },
  }).replacementShape
  const replaceAtRuntime = bound.replaceOne as unknown as (
    filter: unknown,
    replacement: unknown,
    options?: unknown,
  ) => Promise<unknown>
  await expect(replaceAtRuntime({ customerId: "c1" }, { customerId: "c1" })).rejects.toMatchObject({
    operation: "replaceOne",
    reason: "missingField",
    path: "amount",
  })
  await expect(
    replaceAtRuntime(
      { amount: 25 },
      { customerId: "c1", amount: 25, address: { note: "incomplete" } },
    ),
  ).rejects.toMatchObject({ operation: "replaceOne", reason: "missingField", path: "address.city" })
  await expect(
    replaceAtRuntime(
      { amount: 25 },
      { id: "mutated", customerId: "c1", amount: 25, address: { city: "Athens" } },
    ),
  ).rejects.toMatchObject({ operation: "replaceOne", reason: "unknownField", path: "id" })
  await expect(
    replaceAtRuntime({ amount: 25 }, { customerId: "c1", address: { city: "Athens" } }),
  ).rejects.toMatchObject({ operation: "replaceOne", reason: "missingField", path: "amount" })
  await expect(
    replaceAtRuntime(
      { customerId: "c1" },
      { customerId: "c1", amount: 25, address: { city: "Athens" } },
      { upsert: true },
    ),
  ).rejects.toMatchObject({ operation: "replaceOne", reason: "missingUpsertId" })
  await expect(
    replaceAtRuntime(
      { id: { $gte: "order-1" } },
      { customerId: "c1", amount: 25, address: { city: "Athens" } },
      { upsert: true },
    ),
  ).rejects.toMatchObject({ operation: "replaceOne", reason: "missingUpsertId" })
  await expect(replaceAtRuntime({}, { customerId: "c1", amount: 25 })).rejects.toMatchObject({
    operation: "replaceOne",
    reason: "emptyFilter",
  })
  expect(replaceOne).not.toHaveBeenCalled()
})

it("accepts a mapped ID equality alongside predicates and validates result IDs", async () => {
  const replaceOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 1,
    upsertedId: 42,
  })
  const stringOrders = collection("orders", { id: string("_id"), amount: number() })
  const bound = mongoshape(driverDb({ replaceOne }), { schema: { stringOrders } }).stringOrders
  await expect(
    bound.replaceOne({ id: { $eq: "created", $ne: "other" } }, { amount: 25 }, { upsert: true }),
  ).rejects.toMatchObject({ operation: "replaceOne", phase: "result", reason: "typeMismatch" })
  expect(replaceOne).toHaveBeenCalledExactlyOnceWith(
    { _id: { $eq: "created", $ne: "other" } },
    { amount: 25 },
    { upsert: true },
  )
})

it("returns a typed ID for a replacement upsert from an unconditional ID equality", async () => {
  const replaceOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 1,
    upsertedId: "created",
  })
  const stringOrders = collection("orders", { id: string("_id"), amount: number() })
  const bound = mongoshape(driverDb({ replaceOne }), { schema: { stringOrders } }).stringOrders
  const result = await bound.replaceOne(
    { $and: [{ id: { $eq: "created" } }] },
    { amount: 25 },
    { upsert: true },
  )
  expect(result).toStrictEqual({
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 1,
    upsertedId: "created",
  })
  expect(replaceOne).toHaveBeenCalledExactlyOnceWith(
    { $and: [{ _id: { $eq: "created" } }] },
    { amount: 25 },
    { upsert: true },
  )
})

it("rejects an acknowledged update with a missing modified count", async () => {
  const updateMany = vi.fn().mockResolvedValue({ acknowledged: true, matchedCount: 1 })
  const bound = mongoshape(driverDb({ updateMany }), { schema: { orders } }).orders
  await expect(bound.updateMany({}, { $inc: { amount: 5 } })).rejects.toMatchObject({
    operation: "updateMany",
    phase: "result",
    reason: "invalidUpdateResult",
  })
})

it("validates an update upsert before forwarding it and returns its typed ID", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 1,
    upsertedId: new ObjectId("507f1f77bcf86cd799439011"),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders } }).orders
  await expect(
    bound.updateOne(
      { customerId: "c1" },
      { $set: { amount: 25 }, $setOnInsert: { id: new ObjectId() } },
      { upsert: true },
    ),
  ).resolves.toStrictEqual({
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 1,
    upsertedId: new ObjectId("507f1f77bcf86cd799439011"),
  })
  expect(updateOne).toHaveBeenCalledWith(
    { customer_id: "c1" },
    { $set: { total_amount: 25 }, $setOnInsert: { _id: expect.any(ObjectId) } },
    { upsert: true },
  )
})

it("rejects an incomplete possible insert before driver work", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders } }).orders
  await expect(
    bound.updateOne({ amount: { $gt: 10 } }, { $set: { customerId: "c1" } }, { upsert: true }),
  ).rejects.toMatchObject({ operation: "updateOne", phase: "input", reason: "missingField" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("rejects set-on-insert without upsert and conflicting custom IDs locally", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders } }).orders
  const updateAtRuntime = bound.updateOne as unknown as (
    filter: unknown,
    update: unknown,
    options: unknown,
  ) => Promise<unknown>
  await expect(
    updateAtRuntime({ customerId: "c1" }, { $setOnInsert: { amount: 25 } }, {}),
  ).rejects.toMatchObject({ reason: "upsertRequired" })
  const filterId = new ObjectId()
  await expect(
    bound.updateOne(
      { id: filterId, customerId: "c1" },
      { $setOnInsert: { id: new ObjectId(), amount: 25 } },
      { upsert: true },
    ),
  ).rejects.toMatchObject({ reason: "incompatibleUpsertId" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("rejects duplicate unconditional equalities and non-boolean upsert options before driver work", async () => {
  const updateOne = vi.fn()
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders } }).orders
  const id = new ObjectId()
  await expect(
    bound.updateOne(
      { $and: [{ id }, { id: new ObjectId() }], customerId: "c1" },
      { $set: { amount: 25 } },
      { upsert: true },
    ),
  ).rejects.toMatchObject({ reason: "ambiguousUpsertEquality" })
  await expect(
    bound.updateOne({ customerId: "c1" }, { $set: { amount: 25 } }, {
      upsert: "yes",
    } as unknown as { upsert: boolean }),
  ).rejects.toMatchObject({ reason: "invalidOption", path: "upsert" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("accepts equivalent UUID filter and insert IDs and returns typed string and UUID upsert IDs", async () => {
  const stringId = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 1,
    upsertedId: "created",
  })
  const stringDefinition = collection("string-ids", { id: string("_id"), label: string() })
  const stringBound = mongoshape(driverDb({ updateOne: stringId }), {
    schema: { stringDefinition },
  }).stringDefinition
  const stringResult = await stringBound.updateOne(
    { id: "created", label: "new" },
    { $setOnInsert: { id: "created" } },
    { upsert: true },
  )
  const stringResultId: string | null = stringResult.upsertedId
  expect(stringResultId).toBe("created")

  const uuidValue = new UUID("00112233-4455-6677-8899-aabbccddeeff")
  const uuidId = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 1,
    upsertedId: uuidValue,
  })
  const uuidDefinition = collection("uuid-ids", { id: uuid("_id"), label: string() })
  const uuidBound = mongoshape(driverDb({ updateOne: uuidId }), {
    schema: { uuidDefinition },
  }).uuidDefinition
  const uuidResult = await uuidBound.updateOne(
    { id: new UUID(uuidValue.toString()), label: "new" },
    { $setOnInsert: { id: new UUID(uuidValue.toString()) } },
    { upsert: true },
  )
  const uuidResultId: UUID | null = uuidResult.upsertedId
  expect(uuidResultId).toBe(uuidValue)
  expect(uuidId).toHaveBeenCalledOnce()
})

it("supports updateMany upserts with typed result fields", async () => {
  const updateMany = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const bound = mongoshape(driverDb({ updateMany }), { schema: { orders } }).orders
  const result = await bound.updateMany(
    { customerId: "c1" },
    { $set: { amount: 25 } },
    { upsert: true },
  )
  const typedId: ObjectId | null = result.upsertedId
  expect(typedId).toBeNull()
  expect(updateMany).toHaveBeenCalledOnce()
})

it("validates Decimal128 multiplication and both possible min and max values without reading", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const findOne = vi.fn()
  const definition = collection("decimal-upserts", {
    id: objectId("_id"),
    amount: oneOf(["low", "high"]),
    decimalAmount: decimal128(),
  })
  const bound = mongoshape(driverDb({ updateOne, findOne }), { schema: { definition } }).definition
  await bound.updateOne(
    { id: new ObjectId(), amount: "low" },
    { $min: { amount: "high" }, $mul: { decimalAmount: Decimal128.fromString("2.50") } },
    { upsert: true },
  )
  await bound.updateOne(
    { id: new ObjectId(), amount: "low" },
    { $max: { amount: "high" }, $mul: { decimalAmount: Decimal128.fromString("2.50") } },
    { upsert: true },
  )
  expect(updateOne).toHaveBeenCalledTimes(2)
  expect(findOne).not.toHaveBeenCalled()
})

it("validates embedded $set and array additions without remapping stored child names", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const definition = collection("embedded-upserts", {
    id: objectId("_id"),
    profile: object({ city: string("city_name") }),
    items: array(object({ sku: string("sku_code"), quantity: number() })),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { definition } }).definition
  await bound.updateOne(
    { id: new ObjectId() },
    {
      $set: { profile: { city: "Athens" } },
      $push: { items: { sku: "p1", quantity: 2 } },
    },
    { upsert: true },
  )
  expect(updateOne).toHaveBeenCalledWith(
    { _id: expect.any(ObjectId) },
    {
      $set: { profile: { city_name: "Athens" } },
      $push: { items: { sku_code: "p1", quantity: 2 } },
    },
    { upsert: true },
  )
})

it("does not infer required values from disjunctions and requires custom upsert IDs", async () => {
  const updateOne = vi.fn()
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders } }).orders
  await expect(
    bound.updateOne(
      { $or: [{ customerId: "c1" }, { customerId: "c2" }] },
      { $set: { amount: 25 } },
      { upsert: true },
    ),
  ).rejects.toMatchObject({ reason: "missingField" })

  const stringIdOrders = collection("string-id-orders", {
    id: string("_id"),
    label: string(),
  })
  const stringIdBound = mongoshape(driverDb({ updateOne }), {
    schema: { orders: stringIdOrders },
  }).orders
  await expect(
    stringIdBound.updateOne({ label: "new" }, { $set: { label: "new" } }, { upsert: true }),
  ).rejects.toMatchObject({ reason: "missingField", path: "id" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("rejects singleton membership and all predicates that can seed unsafe array fields", async () => {
  const updateOne = vi.fn()
  const definition = collection("array-filter-upserts", {
    id: objectId("_id"),
    label: string(),
    tags: array(string()).optional(),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { definition } }).definition
  await expect(
    bound.updateOne({ tags: { $in: ["abc"] } }, { $set: { label: "new" } }, { upsert: true }),
  ).rejects.toMatchObject({ reason: "ambiguousUpsertPredicate" })
  await expect(
    bound.updateOne({ tags: { $all: ["abc"] } }, { $set: { label: "new" } }, { upsert: true }),
  ).rejects.toMatchObject({ reason: "ambiguousUpsertPredicate" })
  await expect(
    bound.updateOne(
      { $and: [{ tags: { $in: ["abc"] } }] },
      { $set: { label: "new" } },
      { upsert: true },
    ),
  ).rejects.toMatchObject({ reason: "ambiguousUpsertPredicate" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("allows disjunctions and scalar membership when updates supply all required values", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders } }).orders
  await bound.updateOne(
    { $or: [{ customerId: "first" }, { customerId: "second" }] },
    { $set: { customerId: "new", amount: 25 } },
    { upsert: true },
  )
  await bound.updateOne(
    { customerId: { $in: ["first"] } },
    { $set: { customerId: "new", amount: 25 } },
    { upsert: true },
  )
  expect(updateOne).toHaveBeenCalledTimes(2)
})

it("prepares untouched insert defaults in $setOnInsert and checks factories early", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 1,
    modifiedCount: 1,
    upsertedCount: 0,
    upsertedId: null,
  })
  const factory = vi.fn(() => "open")
  const definition = collection("orders", {
    id: objectId("_id"),
    customerId: string("customer_id"),
    status: string().default(factory),
    amount: number(),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders
  await expect(
    bound.updateOne({ customerId: "c1" }, { $set: { amount: 25 } }, { upsert: true }),
  ).resolves.toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
    upsertedCount: 0,
    upsertedId: null,
  })
  expect(factory).toHaveBeenCalledExactlyOnceWith()
  expect(updateOne).toHaveBeenCalledWith(
    { customer_id: "c1" },
    { $set: { amount: 25 }, $setOnInsert: { status: "open", _id: expect.any(ObjectId) } },
    { upsert: true },
  )
})

it("keeps explicit nullable nulls and never restores defaults touched by update operators", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const defaultFactory = vi.fn(() => "default")
  const arrayFactory = vi.fn(() => ["initial"])
  const definition = collection("nullable-defaults", {
    id: objectId("_id"),
    customerId: string("customer_id"),
    requiredNullable: string("required_nullable").nullable(),
    defaulted: string("defaulted").optional().default(defaultFactory),
    values: array("values", string()).optional().default(arrayFactory),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { definition } }).definition
  await bound.updateOne(
    { customerId: "c1" },
    { $unset: { defaulted: 1 }, $pull: { values: "initial" } },
    { upsert: true },
  )
  expect(updateOne).toHaveBeenCalledWith(
    { customer_id: "c1" },
    {
      $unset: { defaulted: "" },
      $pull: { values: "initial" },
      $setOnInsert: { _id: expect.any(ObjectId), required_nullable: null },
    },
    { upsert: true },
  )
  expect(defaultFactory).not.toHaveBeenCalled()
  expect(arrayFactory).not.toHaveBeenCalled()
})

it("does not generate defaults for fields already supplied by filter equalities", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const factory = vi.fn(() => "open")
  const definition = collection("equality-defaults", {
    id: objectId("_id"),
    status: string().default(factory),
    amount: number(),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { definition } }).definition
  await bound.updateOne(
    { id: new ObjectId(), status: "paid" },
    { $set: { amount: 25 } },
    { upsert: true },
  )
  expect(factory).not.toHaveBeenCalled()
  expect(updateOne.mock.calls[0]?.[1]).toEqual({ $set: { amount: 25 } })
})

it("keeps an object default from overlapping a child assignment", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const factory = vi.fn(() => ({ city: "Athens" }))
  const definition = collection("object-defaults", {
    id: objectId("_id"),
    profile: object({ city: string("city_name") }).default(factory),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { definition } }).definition
  await bound.updateOne(
    { id: new ObjectId() },
    { $set: { "profile.city": "Thessaloniki" } },
    { upsert: true },
  )
  expect(factory).not.toHaveBeenCalled()
  expect(updateOne.mock.calls[0]?.[1]).toEqual({ $set: { "profile.city_name": "Thessaloniki" } })
})

it("sends nullable object defaults and leaves an unset optional parent absent", async () => {
  const updateOne = vi.fn().mockResolvedValue({
    acknowledged: true,
    matchedCount: 0,
    modifiedCount: 0,
    upsertedCount: 0,
    upsertedId: null,
  })
  const optionalFactory = vi.fn(() => ({ city: "Athens" }))
  const definition = collection("nullable-object-defaults", {
    id: objectId("_id"),
    nullableProfile: object({ city: string("city_name") })
      .nullable()
      .default(null),
    optionalProfile: object({ city: string("city_name") })
      .optional()
      .default(optionalFactory),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { definition } }).definition
  await bound.updateOne(
    { id: new ObjectId() },
    { $unset: { optionalProfile: 1 } },
    { upsert: true },
  )
  expect(optionalFactory).not.toHaveBeenCalled()
  expect(updateOne.mock.calls[0]?.[1]).toEqual({
    $unset: { optionalProfile: "" },
    $setOnInsert: { nullableProfile: null },
  })
})

it("rejects a pull from an absent required nullable array without restoring its default", async () => {
  const updateOne = vi.fn()
  const factory = vi.fn(() => ["initial"])
  const definition = collection("pulled-nullable-arrays", {
    id: objectId("_id"),
    values: array(string()).nullable().default(factory),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { definition } }).definition
  await expect(
    bound.updateOne({ id: new ObjectId() }, { $pull: { values: "initial" } }, { upsert: true }),
  ).rejects.toMatchObject({ reason: "missingField", path: "values" })
  expect(factory).not.toHaveBeenCalled()
  expect(updateOne).not.toHaveBeenCalled()
})

it("maps each pushed embedded value without applying insert defaults", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    items: array(
      "item_list",
      object("item_list", {
        productId: string("product_id"),
        quantity: number(),
        label: string().optional().default("new"),
      }),
    ),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      { $push: { items: { $each: [{ productId: "p1", quantity: 2 }] } } },
    ),
  ).resolves.toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(updateOne).toHaveBeenCalledWith(
    { _id: expect.anything() },
    { $push: { item_list: { $each: [{ product_id: "p1", quantity: 2 }] } } },
  )
  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      { $addToSet: { items: { productId: "p2", quantity: 1 } } },
    ),
  ).resolves.toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(updateOne).toHaveBeenCalledWith(
    { _id: expect.anything() },
    { $addToSet: { item_list: { product_id: "p2", quantity: 1 } } },
  )
})

it("maps a pull element condition and rejects invalid batch elements before execution", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    addresses: array(
      "address_list",
      object({ postalCode: string("postal_code"), score: number() }),
    ),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      { $pull: { addresses: { postalCode: { $in: ["10558", "11527"] }, score: { $gte: 2 } } } },
    ),
  ).resolves.toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(updateOne).toHaveBeenCalledWith(
    { _id: expect.anything() },
    { $pull: { address_list: { postal_code: { $in: ["10558", "11527"] }, score: { $gte: 2 } } } },
  )

  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      // @ts-expect-error Invalid embedded values must be rejected.
      { $push: { addresses: { $each: [{ postalCode: "10558", score: "high" }] } } },
    ),
  ).rejects.toMatchObject({ reason: "typeMismatch" })
  expect(updateOne).toHaveBeenCalledTimes(1)
})

it("maps positional update paths and named array filters at the driver boundary", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    addresses: array(
      "address_list",
      object({ postalCode: string("postal_code"), score: number() }),
    ),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await bound.updateOne(
    { addresses: { $elemMatch: { postalCode: "10558" } } },
    { $set: { "addresses.$.postalCode": "10001" } },
  )
  expect(updateOne).toHaveBeenLastCalledWith(
    { address_list: { $elemMatch: { postal_code: "10558" } } },
    { $set: { "address_list.$.postal_code": "10001" } },
  )
  await bound.updateOne(
    { id: new ObjectId() },
    { $set: { "addresses.$[target].postalCode": "10001" } },
    { arrayFilters: [{ "target.postalCode": "10558", "target.score": { $gte: 2 } }] },
  )
  expect(updateOne).toHaveBeenLastCalledWith(
    { _id: expect.anything() },
    { $set: { "address_list.$[target].postal_code": "10001" } },
    { arrayFilters: [{ "target.postal_code": "10558", "target.score": { $gte: 2 } }] },
  )
})

it("supports scalar array elements and rejects ambiguous first-element bindings", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    tags: array("tag_list", string()),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders
  await bound.updateOne(
    { tags: { $elemMatch: { $eq: "priority" } } },
    { $set: { "tags.$": "urgent" } },
  )
  expect(updateOne).toHaveBeenLastCalledWith(
    { tag_list: { $elemMatch: { $eq: "priority" } } },
    { $set: { "tag_list.$": "urgent" } },
  )
  await bound.updateOne(
    { id: new ObjectId() },
    { $set: { "tags.$[tag]": "urgent" } },
    { arrayFilters: [{ tag: { $eq: "priority" } }] },
  )
  expect(updateOne).toHaveBeenLastCalledWith(
    { _id: expect.anything() },
    { $set: { "tag_list.$[tag]": "urgent" } },
    { arrayFilters: [{ tag: { $eq: "priority" } }] },
  )
  await bound.updateOne(
    { id: new ObjectId() },
    { $set: { "tags.$[tag]": "urgent" } },
    {
      arrayFilters: [{ $and: [{ tag: { $eq: "priority" } }, { tag: { $ne: "muted" } }] }],
    },
  )
  expect(updateOne).toHaveBeenLastCalledWith(
    { _id: expect.anything() },
    { $set: { "tag_list.$[tag]": "urgent" } },
    { arrayFilters: [{ $and: [{ tag: { $eq: "priority" } }, { tag: { $ne: "muted" } }] }] },
  )
  await expect(
    bound.updateOne({ id: new ObjectId() }, { $set: { "tags.$": "urgent" } }),
  ).rejects.toMatchObject({ reason: "missingPositionalBinding" })
  await expect(
    bound.updateOne({ tags: { $elemMatch: { $eq: "priority" } } }, {
      $set: { "tags.$.invalid": "urgent" },
    } as never),
  ).rejects.toMatchObject({ reason: "unsupportedUpdatePath" })
  expect(updateOne).toHaveBeenCalledTimes(3)
})

it("accepts direct scalar bindings for the first matching array element", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    tags: array("tag_list", string()),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await bound.updateOne({ tags: { $contains: "priority" } }, { $set: { "tags.$": "urgent" } })
  expect(updateOne).toHaveBeenCalledWith(
    { tag_list: { $elemMatch: { $eq: "priority" } } },
    { $set: { "tag_list.$": "urgent" } },
  )
  await bound.updateOne({ tags: { $in: ["priority"] } }, { $set: { "tags.$": "urgent" } })
  expect(updateOne).toHaveBeenLastCalledWith(
    { tag_list: { $in: ["priority"] } },
    { $set: { "tag_list.$": "urgent" } },
  )
})

it("does not treat negative, empty, nullable, or conditional matches as a positional binding", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    tags: array("tag_list", string()),
    nullableTags: array("nullable_tag_list", string().nullable()),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await expect(
    bound.updateOne({ tags: { $in: [] } }, { $set: { "tags.$": "urgent" } }),
  ).rejects.toMatchObject({ reason: "missingPositionalBinding" })
  await expect(
    bound.updateOne({ nullableTags: { $in: [null] } }, { $set: { "nullableTags.$": "urgent" } }),
  ).rejects.toMatchObject({ reason: "missingPositionalBinding" })
  await expect(
    bound.updateOne({ tags: { $nin: ["muted"] } }, { $set: { "tags.$": "urgent" } }),
  ).rejects.toMatchObject({ reason: "missingPositionalBinding" })
  await expect(
    bound.updateOne({ tags: { $all: ["priority", "sale"] } }, { $set: { "tags.$": "urgent" } }),
  ).rejects.toMatchObject({ reason: "missingPositionalBinding" })
  await expect(
    bound.updateOne(
      { $or: [{ tags: { $elemMatch: { $eq: "priority" } } }] },
      { $set: { "tags.$": "urgent" } },
    ),
  ).rejects.toMatchObject({ reason: "missingPositionalBinding" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("maps logical array filters using application field names", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    addresses: array(
      "address_list",
      object("address", { postalCode: string("postal_code"), score: number() }),
    ),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await bound.updateOne(
    { id: new ObjectId() },
    { $set: { "addresses.$[target].postalCode": "10001" } },
    {
      arrayFilters: [{ $or: [{ "target.postalCode": "10558" }, { "target.score": { $gte: 2 } }] }],
    },
  )
  expect(updateOne).toHaveBeenLastCalledWith(
    { _id: expect.anything() },
    { $set: { "address_list.$[target].postal_code": "10001" } },
    {
      arrayFilters: [{ $or: [{ "target.postal_code": "10558" }, { "target.score": { $gte: 2 } }] }],
    },
  )
})

it("rejects competing array bindings across logical filter branches", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    addresses: array("address_list", object({ postalCode: string("postal_code") })),
    tags: array("tag_list", string()),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await expect(
    bound.updateOne(
      {
        $or: [
          { addresses: { $elemMatch: { postalCode: "10558" } } },
          { tags: { $contains: "priority" } },
        ],
      },
      { $set: { "addresses.$.postalCode": "10001" } },
    ),
  ).rejects.toMatchObject({ reason: "ambiguousPositionalBinding" })
  await expect(
    bound.updateOne(
      {
        $or: [
          { addresses: { $elemMatch: { postalCode: "10558" } } },
          { addresses: { $elemMatch: { postalCode: "11527" } } },
        ],
      },
      { $set: { "addresses.$.postalCode": "10001" } },
    ),
  ).rejects.toMatchObject({ reason: "ambiguousPositionalBinding" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("rejects one named identifier bound to arrays with different element schemas", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    addresses: array("address_list", object({ postalCode: string("postal_code") })),
    scores: array("score_list", object({ score: number() })),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      {
        $set: {
          "addresses.$[target].postalCode": "10001",
          "scores.$[target].score": 2,
        },
      },
      { arrayFilters: [{ "target.postalCode": "10558" }] },
    ),
  ).rejects.toMatchObject({ reason: "incompatibleArrayFilterBinding" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("uses element conditions to guard nullable array elements", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    addresses: array(
      "address_list",
      object({
        postalCode: string("postal_code"),
        details: object({ label: string() }).nullable(),
      }).nullable(),
    ),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await bound.updateOne(
    { id: new ObjectId() },
    { $set: { "addresses.$[address].postalCode": "10001" } },
    { arrayFilters: [{ "address.postalCode": "10558" }] },
  )
  expect(updateOne).toHaveBeenCalledOnce()

  await bound.updateOne(
    { id: new ObjectId() },
    { $set: { "addresses.$[address].details.label": "verified" } },
    { arrayFilters: [{ "address.details": { $hasValue: true } }] },
  )
  expect(updateOne).toHaveBeenLastCalledWith(
    { _id: expect.anything() },
    { $set: { "address_list.$[address].details.label": "verified" } },
    {
      arrayFilters: [
        {
          $and: [{}, { "address.details": { $exists: true, $ne: null } }],
        },
      ],
    },
  )
  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      { $set: { "addresses.$[address].postalCode": "10002" } },
      { arrayFilters: [{ "address.postalCode": { $exists: false } }] },
    ),
  ).rejects.toMatchObject({ reason: "unsafeNestedUpdate" })

  await expect(
    bound.updateOne({ id: new ObjectId() }, { $set: { "addresses.$[].postalCode": "10001" } }),
  ).rejects.toMatchObject({ reason: "unsafeNestedUpdate" })
  expect(updateOne).toHaveBeenCalledTimes(2)
})

it("rejects missing, unused, and invalid array filters before driver work", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    addresses: array("address_list", object({ postalCode: string("postal_code") })),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders
  const filter = { id: new ObjectId() }
  await expect(
    bound.updateOne(filter, { $set: { "addresses.$[address].postalCode": "10001" } }),
  ).rejects.toMatchObject({ reason: "missingArrayFilter" })
  await expect(
    bound.updateOne(
      filter,
      { $set: { "addresses.$[address].postalCode": "10001" } },
      // @ts-expect-error Runtime also rejects an unknown identifier.
      { arrayFilters: [{ "other.postalCode": "10558" }] },
    ),
  ).rejects.toMatchObject({ reason: "invalidArrayFilterIdentifier" })
  await expect(
    bound.updateOne(
      filter,
      { $set: { "addresses.$[].postalCode": "10001" } },
      // @ts-expect-error Runtime also rejects filters unused by the update.
      { arrayFilters: [{ "address.postalCode": "10558" }] },
    ),
  ).rejects.toMatchObject({ reason: "unusedArrayFilter" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("keeps single value validation paths and rejects malformed array modifiers before execution", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const definition = collection("orders", {
    id: objectId("_id"),
    addresses: array("address_list", object({ postalCode: string("postal_code") })),
    tags: array(string()),
  })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { orders: definition } }).orders

  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      // @ts-expect-error Invalid single elements are rejected before driver work.
      { $push: { addresses: { postalCode: 2 } } },
    ),
  ).rejects.toMatchObject({ path: "addresses.postalCode", reason: "typeMismatch" })
  expect(updateOne).not.toHaveBeenCalled()

  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      // @ts-expect-error Invalid scalar values are rejected before driver work.
      { $push: { tags: 5 } },
    ),
  ).rejects.toMatchObject({ path: "tags", reason: "typeMismatch" })
  expect(updateOne).not.toHaveBeenCalled()

  for (const modifier of [
    { $each: [{ postalCode: "10558" }], postalCode: "11527" },
    { $each: [{ postalCode: "10558" }], extra: true },
  ]) {
    await expect(
      bound.updateOne(
        { id: new ObjectId() },
        // @ts-expect-error Malformed $each modifier objects are rejected before driver work.
        { $push: { addresses: modifier } },
      ),
    ).rejects.toMatchObject({ path: "addresses", reason: "invalidArrayUpdate" })
  }
  await expect(
    bound.updateOne(
      { id: new ObjectId() },
      // @ts-expect-error Invalid $pull conditions are rejected before driver work.
      { $pull: { addresses: { postalCode: { $gte: 2 } } } },
    ),
  ).rejects.toMatchObject({ path: "addresses.postalCode.$gte", reason: "typeMismatch" })
  expect(updateOne).not.toHaveBeenCalled()
})
