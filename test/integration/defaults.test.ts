import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { first, commands } = useDatabase()

it("rejects an invalid factory result before any write with default phase", async () => {
  const definition = api.collection("bad_default", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    // @ts-expect-error invalid default factory
    status: api.oneOf(["open", "paid"]).default(() => "pending"),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const before = commands.length
  const error = await validationError(db.insertOne({ customerId: "invalid-default", amount: 4 }))
  expect(error.phase).toBe("default")
  expect(error.path).toBe("status")
  expect(commands.slice(before).filter((command) => command.commandName === "insert")).toHaveLength(
    0,
  )
})

it("reports undeclared nested factory output in the default phase", async () => {
  const definition = api.collection("extra_default", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    billing: api
      .object({ postalCode: api.string("postal_code") })
      .default(() => ({ postalCode: "A", extra: "secret" })),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
  try {
    const error = await validationError(db.insertOne({ customerId: "bad-default", amount: 1 }))
    expect(error).toMatchObject({
      phase: "default",
      path: "billing.extra",
      reason: "unknownField",
    })
    expect(insertSpy).not.toHaveBeenCalled()
  } finally {
    insertSpy.mockRestore()
  }
})

it("reports mapped paths for nested default accessors and hidden symbol keys", async () => {
  const accessor = Object.defineProperty({}, "postalCode", {
    enumerable: true,
    get() {
      return "x"
    },
  })
  const symbolValue = { postalCode: "x", [Symbol("hidden")]: true }
  for (const [value, reason] of [
    [accessor, "invalidInput"],
    [symbolValue, "unsupportedKey"],
  ]) {
    const definition = api.collection(`bad_nested_default_${reason}`, {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      billing: api
        .object("billing_address", { postalCode: api.string("postal_code") })
        // @ts-expect-error invalid default factory
        .default(() => value),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    await expect(db.insertOne({ customerId: "bad", amount: 1 })).rejects.toMatchObject({
      phase: "default",
      path: reason === "invalidInput" ? "billing.postalCode" : "billing",
      reason,
      storedPath: reason === "invalidInput" ? "billing_address.postal_code" : "billing_address",
    })
  }
})

it("runs factories once per omission and prepares independent mutable address values", async () => {
  let runs = 0
  const definition = api.collection("fresh_defaults", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    shipping: api.object({ postalCode: api.string("postal_code") }).default(() => {
      runs++
      return { postalCode: `P${runs}` }
    }),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const one = await db.insertOne({ customerId: "one", amount: 1 })
  const two = await db.insertOne({ customerId: "two", amount: 2 })
  expect(runs).toBe(2)
  const firstAddress = (await db.findOne({ id: one }))!.shipping
  const secondAddress = (await db.findOne({ id: two }))!.shipping
  expect(firstAddress).toEqual({ postalCode: "P1" })
  expect(secondAddress).toEqual({ postalCode: "P2" })
  firstAddress.postalCode = "mutated"
  expect((await db.findOne({ id: two }))!.shipping.postalCode).toBe("P2")
})

it("runs child factories once only for supplied or defaulted parents and preflights later input", async () => {
  let childRuns = 0
  let parentRuns = 0
  let statusRuns = 0
  const address = {
    postalCode: api.string().default(() => {
      childRuns++
      return `C${childRuns}`
    }),
  }
  const definition = api.collection("nested_factory_counts", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    status: api.oneOf(["open", "paid"]).default(() => {
      statusRuns++
      return "open"
    }),
    shipping: api.object(address).nullable().optional(),
    defaulted: api.object(address).default(() => {
      parentRuns++
      return {}
    }),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
  try {
    const before = await db.insertOne({
      customerId: "before",
      amount: 1,
      shipping: {},
      defaulted: {},
    })
    const after = await db.insertOne({ customerId: "after", amount: 2, shipping: null })
    expect(childRuns).toBe(3)
    expect(parentRuns).toBe(1)
    expect(statusRuns).toBe(2)
    expect((await db.findOne({ id: before }))!.shipping!.postalCode).toBe("C1")
    expect((await db.findOne({ id: before }))!.defaulted.postalCode).toBe("C2")
    expect((await db.findOne({ id: after }))!.shipping).toBeNull()
    expect((await db.findOne({ id: after }))!.defaulted.postalCode).toBe("C3")
    expect([childRuns, parentRuns, statusRuns]).toEqual([3, 1, 2])
    const priorRuns = [childRuns, parentRuns, statusRuns]
    await expect(
      // @ts-expect-error invalid amount
      db.insertOne({ customerId: "invalid-late", amount: "bad", shipping: {}, defaulted: {} }),
    ).rejects.toBeInstanceOf(api.MongoShapeValidationError)
    expect([childRuns, parentRuns, statusRuns]).toEqual(priorRuns)
    expect(insertSpy).toHaveBeenCalledTimes(2)
  } finally {
    insertSpy.mockRestore()
  }
})

it("clones mutable Date and BSON defaults before each driver call", async () => {
  const sourceDate = new Date("2026-01-02T00:00:00Z")
  const sourceBinary = new api.Binary(Buffer.from([1, 2, 3]))
  const definition = api.collection("mutable_defaults", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    occurredAt: api.date().default(sourceDate),
    payload: api.binary().default(sourceBinary),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
  try {
    await db.insertOne({ customerId: "one", amount: 1 })
    await db.insertOne({ customerId: "two", amount: 2 })
    const firstDoc = insertSpy.mock.calls[0]![0]
    const secondDoc = insertSpy.mock.calls[1]![0]
    expect(firstDoc.occurredAt).not.toBe(secondDoc.occurredAt)
    expect(firstDoc.payload).not.toBe(secondDoc.payload)
    firstDoc.occurredAt.setUTCFullYear(2030)
    firstDoc.payload.buffer[0] = 9
    expect(secondDoc.occurredAt.toISOString()).toBe("2026-01-02T00:00:00.000Z")
    expect(secondDoc.payload.buffer[0]).toBe(1)
    expect(sourceDate.toISOString()).toBe("2026-01-02T00:00:00.000Z")
    expect(sourceBinary.buffer[0]).toBe(1)
  } finally {
    insertSpy.mockRestore()
  }
})

it("copies only Binary bytes through position and rejects invalid factories before writes", async () => {
  const binary = new api.Binary()
  binary.put(7)
  expect(binary.buffer.length).toBeGreaterThan(binary.position)
  for (const [factory, actual] of [
    [async () => "open", "async factory"],
    [(value: unknown) => value, "factory with required arguments"],
  ] as const) {
    const definition = api.collection(`invalid_factory_${actual.replaceAll(" ", "_")}`, {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      // @ts-expect-error invalid default factory
      status: api.string().default(factory),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const spy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      await expect(db.insertOne({ customerId: "bad", amount: 1 })).rejects.toMatchObject({
        phase: "default",
        reason: "invalidDefault",
        actual,
      })
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  }
  const definition = api.collection("binary_position_default", {
    id: api.objectId("_id"),
    customerId: api.string(),
    amount: api.number(),
    payload: api.binary().default(binary),
  })
  const db = api.mongoshape(first, { schema: { shop: definition } }).shop
  const spy = vi.spyOn(api.Collection.prototype, "insertOne")
  try {
    await db.insertOne({ customerId: "binary", amount: 1 })
    const payload = spy.mock.calls[0]![0].payload
    expect(payload.position).toBe(1)
    expect([...payload.value()]).toEqual([7])
  } finally {
    spy.mockRestore()
  }
})
