import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { first, commands } = useDatabase()

it("reuses mapped address fields on insert and full read", async () => {
  const address = { postalCode: api.string("postal_code") }
  const addressOrders = api.collection("address_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]).default("open"),
    shipping: api.object("shipping_address", address).nullable().optional().default(null),
    billing: api.object(address),
  })
  const db = api.mongoshape(first, { schema: { shop: addressOrders } }).shop
  const inserted = await db.insertOne({
    customerId: "address-c1",
    amount: 45,
    billing: { postalCode: "B1" },
  })
  expect(await first.collection("address_orders").findOne({ _id: inserted })).toMatchObject({
    status: "open",
    shipping_address: null,
    billing: { postal_code: "B1" },
  })
  const row = await db.findOne({ id: inserted })
  expect(row).toMatchObject({ status: "open", shipping: null, billing: { postalCode: "B1" } })
  const paidId = await db.insertOne({
    customerId: "address-c2",
    amount: 46,
    status: "paid",
    billing: { postalCode: "B2" },
    shipping: { postalCode: "S2" },
  })
  expect(await first.collection("address_orders").findOne({ _id: paidId })).toStrictEqual({
    _id: paidId,
    customer_id: "address-c2",
    amount: 46,
    status: "paid",
    billing: { postal_code: "B2" },
    shipping_address: { postal_code: "S2" },
  })
  expect(await db.findOne({ id: paidId })).toStrictEqual({
    id: paidId,
    customerId: "address-c2",
    amount: 46,
    status: "paid",
    billing: { postalCode: "B2" },
    shipping: { postalCode: "S2" },
  })
})

it("checks supplied nested input before invoking any insert default", async () => {
  let runs = 0
  const addressOrders = api.collection("address_preflight", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]).default(() => {
      runs++
      return "open"
    }),
    billing: api.object({ postalCode: api.string("postal_code") }),
  })
  const db = api.mongoshape(first, { schema: { shop: addressOrders } }).shop
  const before = commands.length
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
  try {
    const error = await validationError(
      // @ts-expect-error invalid embedded document input
      db.insertOne({ customerId: "bad", amount: 1, billing: { postalCode: 42 } }),
    )
    expect(error.path).toBe("billing.postalCode")
    expect(error.storedPath).toBe("billing.postal_code")
    expect(runs).toBe(0)
    expect(insertSpy).not.toHaveBeenCalled()
    expect(
      commands.slice(before).filter((command) => command.commandName === "insert"),
    ).toHaveLength(0)
    const hidden = { postalCode: "x" }
    Object.defineProperty(hidden, "extra", { value: true })
    await expect(
      db.insertOne({ customerId: "hidden", amount: 1, billing: hidden }),
    ).rejects.toMatchObject({ phase: "input", path: "billing.extra", reason: "unknownField" })
    expect(runs).toBe(0)
    expect(insertSpy).not.toHaveBeenCalled()
  } finally {
    insertSpy.mockRestore()
  }
})

it("rejects an omitted embedded ID before running defaults or calling the driver", async () => {
  let runs = 0
  const definition = api.collection("embedded_required_id", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    nested: api.object({
      required: api.objectId("_id"),
      label: api.string().default(() => {
        runs++
        return "x"
      }),
    }),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
  try {
    await expect(
      // @ts-expect-error invalid embedded document input
      db.insertOne({ customerId: "nested-id", amount: 1, nested: {} }),
    ).rejects.toMatchObject({ phase: "input", path: "nested.required", storedPath: "nested._id" })
    expect(runs).toBe(0)
    expect(insertSpy).not.toHaveBeenCalled()
  } finally {
    insertSpy.mockRestore()
  }
  const nullable = api.collection("embedded_nullable_id", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    nested: api.object({ key: api.objectId("_id").nullable() }),
  })
  const nullableDb = api.mongoshape(first, { schema: { shop: nullable } }).shop
  const inserted = await nullableDb.insertOne({
    customerId: "nested-null",
    amount: 2,
    nested: {},
  })
  expect(await first.collection("embedded_nullable_id").findOne({ _id: inserted })).toStrictEqual({
    _id: inserted,
    customerId: "nested-null",
    amount: 2,
    nested: { _id: null },
  })
})

it.each([
  ["required non-null", false, false, false, "reject"],
  ["required nullable", false, true, false, "write-null"],
  ["optional non-null", true, false, false, "omit"],
  ["optional nullable", true, true, false, "omit"],
  ["optional nullable explicit null default", true, true, true, "write-null"],
] as const)(
  "matches insert and full-read presence rules for %s",
  async (_label, optional, nullable, explicitNullDefault, omission) => {
    const addressField = api.object("shipping_address", { postalCode: api.string("postal_code") })
    const value = nullable ? addressField.nullable() : addressField
    const field = explicitNullDefault
      ? addressField.nullable().optional().default(null)
      : optional
        ? value.optional()
        : value
    const definition = api.collection(`presence_${_label.replaceAll(" ", "_")}`, {
      id: api.objectId("_id"),
      shipping: field,
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    if (omission === "reject")
      // @ts-expect-error invalid embedded document input
      await expect(db.insertOne({})).rejects.toMatchObject({
        phase: "input",
        path: "shipping",
        storedPath: "shipping_address",
      })
    else {
      // @ts-expect-error The table also includes the required, non-nullable variant.
      const id = await db.insertOne({})
      const raw = await first.collection(definition.name).findOne({ _id: id })
      if (omission === "write-null") {
        expect(raw).toHaveProperty("shipping_address", null)
        expect(await db.findOne({ id })).toHaveProperty("shipping", null)
      } else {
        expect(raw).not.toHaveProperty("shipping_address")
        expect(await db.findOne({ id })).not.toHaveProperty("shipping")
      }
    }
    if (!nullable)
      await expect(db.insertOne({ shipping: null })).rejects.toMatchObject({
        phase: "input",
        path: "shipping",
      })
    else {
      const nullId = await db.insertOne({ shipping: null })
      expect(await first.collection(definition.name).findOne({ _id: nullId })).toHaveProperty(
        "shipping_address",
        null,
      )
    }
    // @ts-expect-error invalid embedded document input
    await expect(db.insertOne({ shipping: undefined })).rejects.toMatchObject({
      phase: "input",
      path: "shipping",
    })
    const olderId = new api.ObjectId()
    await first.collection(definition.name).insertOne({ _id: olderId })
    if (!optional)
      await expect(db.findOne({ id: olderId })).rejects.toMatchObject({
        phase: "result",
        path: "shipping",
        storedPath: "shipping_address",
      })
    else expect(await db.findOne({ id: olderId })).not.toHaveProperty("shipping")
  },
)

it("clones mutable scalar values nested in a constant object default", async () => {
  const source = {
    postalCode: "A",
    changedAt: new Date("2026-01-02T00:00:00Z"),
    payload: new api.Binary(Buffer.from([1, 2])),
  }
  const definition = api.collection("nested_mutable_default", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    address: api
      .object({
        postalCode: api.string("postal_code"),
        changedAt: api.date(),
        payload: api.binary(),
      })
      .default(source),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const spy = vi.spyOn(api.Collection.prototype, "insertOne")
  try {
    await db.insertOne({ customerId: "first", amount: 1 })
    await db.insertOne({ customerId: "second", amount: 2 })
    const a = spy.mock.calls[0]![0].address,
      b = spy.mock.calls[1]![0].address
    expect(a.changedAt).not.toBe(b.changedAt)
    expect(a.payload).not.toBe(b.payload)
    a.changedAt.setUTCFullYear(2030)
    a.payload.buffer[0] = 9
    expect(b.changedAt.toISOString()).toBe("2026-01-02T00:00:00.000Z")
    expect(b.payload.buffer[0]).toBe(1)
  } finally {
    spy.mockRestore()
  }
})

it("keeps optional nullable absence distinct from null and rejects object filters", async () => {
  const address = { postalCode: api.string("postal_code") }
  const definition = api.collection("address_optional", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    shipping: api.object("shipping_address", address).nullable().optional(),
    billing: api.object(address),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const absentId = await db.insertOne({
    customerId: "absent",
    amount: 1,
    billing: { postalCode: "A" },
  })
  const nullId = await db.insertOne({
    customerId: "null",
    amount: 2,
    billing: { postalCode: "B" },
    shipping: null,
  })
  expect(await first.collection("address_optional").findOne({ _id: absentId })).not.toHaveProperty(
    "shipping_address",
  )
  expect(await db.findOne({ id: absentId })).not.toHaveProperty("shipping")
  expect(await db.findOne({ id: nullId })).toHaveProperty("shipping", null)
  // @ts-expect-error invalid embedded document input
  await expect(db.findOne({ billing: { postalCode: "A" } })).rejects.toMatchObject({
    reason: "unsupportedFilter",
    phase: "input",
  })
})

it("preserves undeclared fields in embedded documents and array elements on opted-in full reads", async () => {
  const address = api.object({ postalCode: api.string("postal_code").optional() })
  const orders = api.collection("legacy_addresses", {
    id: api.objectId("_id"),
    amount: api.number(),
    billing: address,
    addresses: api.array(address.nullable()),
  })
  const bound = api.mongoshape(first, { schema: { orders } }).orders
  const id = new api.ObjectId()
  await first.collection("legacy_addresses").insertMany([
    { amount: 1, billing: {}, addresses: [] },
    {
      _id: id,
      amount: 2,
      legacy_ref: "PO-9",
      billing: { postal_code: "A", postalCode: "old", note: "gate" },
      addresses: [{ postalCode: "old", zone: 3 }, null, { postal_code: "B", zone: 4 }],
    },
  ])
  const expected = {
    id,
    amount: 2,
    legacy_ref: "PO-9",
    billing: { postalCode: "A", note: "gate" },
    addresses: [{ zone: 3 }, null, { postalCode: "B", zone: 4 }],
  }
  const row = await bound.findOne({}, { includeUndeclared: true, sort: { amount: -1 } })
  expect(row).toStrictEqual(expected)
  expect(JSON.parse(JSON.stringify(row))).toStrictEqual({ ...expected, id: id.toHexString() })

  const options = { includeUndeclared: true, sort: { amount: 1 as const }, skip: 1, limit: 1 }
  const query = bound.find({}, options)
  options.includeUndeclared = false
  expect(await query.toArray()).toStrictEqual([expected])
  const streamed = []
  for await (const order of query) streamed.push(order)
  expect(streamed).toStrictEqual([expected])

  const declared = {
    id,
    amount: 2,
    billing: { postalCode: "A" },
    addresses: [{}, null, { postalCode: "B" }],
  }
  expect(await bound.findOne({ id })).toStrictEqual(declared)
  expect(await bound.aggregate().match({ id }).toArray()).toStrictEqual([declared])
  expect(
    await bound.findOne({ id }, { includeUndeclared: false, projection: { billing: 1 } }),
  ).toStrictEqual({
    id,
    billing: { postalCode: "A" },
  })
})

it("reports mapped nested result paths and omits undeclared stored keys", async () => {
  const address = { postalCode: api.string("postal_code") }
  const definition = api.collection("address_result", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    billing: api.object(address),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const validId = new api.ObjectId()
  const invalidId = new api.ObjectId()
  await first.collection("address_result").insertMany([
    {
      _id: validId,
      customerId: "legacy-extra",
      customer_id: "good",
      amount: 4,
      billing: { postal_code: "A", stray: 1 },
      stray: true,
    },
    { _id: invalidId, customer_id: "bad", amount: 5, billing: { postal_code: 9 } },
  ])
  expect(await db.findOne({ id: validId })).toStrictEqual({
    id: validId,
    customerId: "good",
    amount: 4,
    billing: { postalCode: "A" },
  })
  const error = await validationError(db.findOne({ id: invalidId }))
  expect(error.path).toBe("billing.postalCode")
  expect(error.storedPath).toBe("billing.postal_code")
  expect(await first.collection("address_result").findOne({ _id: validId })).toHaveProperty(
    "billing.stray",
    1,
  )
  expect(await first.collection("address_result").findOne({ _id: validId })).toHaveProperty(
    "stray",
    true,
  )
})
