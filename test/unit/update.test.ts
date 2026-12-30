import { expect, it, vi } from "vitest"
import { ObjectId } from "mongodb"
import { array, collection, mongoshape, number, object, objectId, string } from "../../src/index.ts"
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
  await expect(
    bound.updateOne({ customerId: "c1" }, { $setOnInsert: { amount: 25 } }, {}),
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
