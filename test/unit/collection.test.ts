import { driverDb } from "../helpers/driver.ts"
import { it, describe, expect, vi } from "vitest"
import * as api from "../../src/index.ts"
import { ObjectId, UUID } from "mongodb"

const orders = api.collection("orders", {
  id: api.objectId("_id"),
  customerId: api.string("customer_id"),
  amount: api.number(),
})

describe("collection definitions", () => {
  it.each(["", "$bad", "bad.name", "bad\0name"])("rejects the name %j", (name) => {
    const { collection, objectId, string } = api
    expect(() => collection(name, { id: objectId("_id") })).toThrow()
    // @ts-expect-error invalid field name
    expect(() => collection("orders", { id: objectId("_id"), [name]: string() })).toThrow()
    // @ts-expect-error invalid field name
    expect(() => collection("orders", { id: objectId("_id"), label: string(name) })).toThrow()
  })

  it("requires exactly one supported, unmodified root identifier stored as _id", () => {
    const { collection, objectId, string } = api
    // @ts-expect-error invalid root ID definition
    expect(() => collection("orders", { customerId: string() })).toThrow()
    expect(() => collection("orders", { id: string("_id"), amount: api.number() })).not.toThrow()
    expect(() => collection("orders", { id: api.uuid("_id"), amount: api.number() })).not.toThrow()
    // @ts-expect-error invalid root ID definition
    expect(() => collection("orders", { id: objectId("_id"), _id: objectId() })).toThrow()
    expect(() =>
      // @ts-expect-error invalid root ID definition
      collection("orders", { id: objectId("_id").nullable(), value: string() }),
    ).toThrow()
    expect(() =>
      // @ts-expect-error invalid root ID definition
      collection("orders", { id: objectId("_id").default(new ObjectId()), value: string() }),
    ).toThrow()
    expect(() =>
      // @ts-expect-error invalid root ID definition
      collection("orders", { id: objectId("_id").optional(), value: string() }),
    ).toThrow()
  })

  it("maps and returns caller supplied string and UUID root IDs for single and batch inserts", async () => {
    const stringId = "order-custom-1"
    const uuidId = new UUID("00112233-4455-6677-8899-aabbccddeeff")
    const stringDefinition = api.collection("custom_string_ids", {
      id: api.string("_id"),
      label: api.string(),
    })
    const uuidDefinition = api.collection("custom_uuid_ids", {
      id: api.uuid("_id"),
      label: api.string(),
    })
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const insertMany = vi.fn().mockResolvedValue({
      acknowledged: true,
      insertedIds: { 0: uuidId },
    })
    const bound = api.mongoshape(driverDb({ insertOne, insertMany }), {
      schema: { stringDefinition, uuidDefinition },
    })

    await expect(bound.stringDefinition.insertOne({ id: stringId, label: "single" })).resolves.toBe(
      stringId,
    )
    await expect(
      bound.uuidDefinition.insertMany([{ id: uuidId, label: "batch" }]),
    ).resolves.toEqual([uuidId])
    expect(insertOne.mock.calls[0]![0]).toEqual({ _id: stringId, label: "single" })
    expect(insertMany.mock.calls[0]![0]).toEqual([{ _id: uuidId, label: "batch" }])
    await expect(
      // @ts-expect-error A custom root ID is required at runtime too.
      bound.stringDefinition.insertOne({ label: "missing" }),
    ).rejects.toThrow("expected string, got missing")
    expect(insertOne).toHaveBeenCalledTimes(1)
  })

  it("rejects invalid fields and colliding stored names", () => {
    const { collection, objectId, string, number } = api
    const id = objectId("_id")
    // @ts-expect-error invalid collection definition
    expect(() => objectId(null)).toThrow()
    // @ts-expect-error invalid collection definition
    expect(() => collection("orders", { id, invalid: orders })).toThrow()
    // @ts-expect-error invalid collection definition
    expect(() => collection("orders", { id, invalid: { child: string() } })).toThrow()
    // @ts-expect-error invalid collection definition
    expect(() => collection("orders", { id, a: string("same"), b: number("same") })).toThrow()
    // @ts-expect-error invalid collection definition
    expect(() => collection("orders", { id, label: string("value"), value: number() })).toThrow()
    expect(() =>
      collection("orders", {
        id,
        // @ts-expect-error invalid collection definition
        nested: api.object({ postalCode: string("postal_code"), postal_code: string() }),
      }),
    ).toThrow()
    // @ts-expect-error invalid collection definition
    expect(() => api.object({ postalCode: string() }, { ignored: string() })).toThrow(TypeError)
    // @ts-expect-error invalid collection definition
    expect(() => api.object(new Date())).toThrow(TypeError)
  })

  it("snapshots embedded field maps at declaration without inspecting internals", () => {
    const fields = { postalCode: api.string("postal_code") }
    const address = api.object(fields)
    Object.assign(fields, { extra: api.string("postal_code") })
    const definition = api.collection("orders", { id: api.objectId("_id"), address })
    expect(() => api.mongoshape(driverDb({}), { schema: { shop: definition } })).not.toThrow()
  })

  it("captures root field mappings once", async () => {
    let reads = 0
    const fields = {
      id: api.objectId("_id"),
      a: api.string("first"),
      get b() {
        reads++
        return api.string(reads <= 2 ? "second" : "first") as ReturnType<
          typeof api.string<"second">
        >
      },
    }
    const definition = api.collection("orders", fields)
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const bound = api.mongoshape(driverDb({ insertOne }), { schema: { orders: definition } }).orders
    const id = new ObjectId()

    const returnedId = await bound.insertOne({ id, a: "value-a", b: "value-b" })

    expect(insertOne.mock.calls[0]![0]).toEqual({
      _id: id,
      first: "value-a",
      second: "value-b",
    })
    expect(returnedId).toEqual(id)
    expect(reads).toBe(1)
  })

  it("captures embedded field mappings once", async () => {
    let reads = 0
    const fields = {
      get postalCode() {
        reads++
        return api.string(reads === 1 ? "postal_code" : "changed")
      },
      country: api.string("country_code"),
    }
    const address = api.object(fields)
    const definition = api.collection("orders", { id: api.objectId("_id"), address })
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const bound = api.mongoshape(driverDb({ insertOne }), { schema: { orders: definition } }).orders

    await bound.insertOne({
      id: new ObjectId(),
      address: { postalCode: "known", country: "GR" },
    })

    expect(insertOne.mock.calls[0]![0].address).toEqual({
      postal_code: "known",
      country_code: "GR",
    })
    expect(reads).toBe(1)
  })

  it("rejects a collision in the first field map snapshot", () => {
    let reads = 0
    const fields = {
      id: api.objectId("_id"),
      a: api.string("same"),
      get b() {
        reads++
        return api.string(reads === 1 ? "same" : "unique")
      },
    }

    // @ts-expect-error invalid collection definition
    expect(() => api.collection("orders", fields)).toThrow(TypeError)
    expect(reads).toBe(1)
  })

  it("keeps the first root ID field mapping", async () => {
    let reads = 0
    const fields = {
      get id() {
        reads++
        const original = api.objectId("_id")
        return (reads === 1 ? original : api.string("_id")) as typeof original
      },
      label: api.string(),
    }
    const definition = api.collection("orders", fields)
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const bound = api.mongoshape(driverDb({ insertOne }), { schema: { orders: definition } }).orders
    const id = new ObjectId()

    const returnedId = await bound.insertOne({ id, label: "kept" })

    expect(insertOne.mock.calls[0]![0]).toEqual({ _id: id, label: "kept" })
    expect(returnedId).toEqual(id)
    expect(reads).toBe(1)
  })

  it("rejects malformed oneOf choices and the removed choices-then-name call", () => {
    const sparseChoices = ["open"]
    sparseChoices.length = 2
    // @ts-expect-error invalid oneOf arguments
    expect(() => api.oneOf(sparseChoices)).toThrow(TypeError)
    // @ts-expect-error invalid oneOf arguments
    expect(() => api.oneOf(["open"], "status_text")).toThrow(TypeError)
    // @ts-expect-error invalid oneOf arguments
    expect(() => api.oneOf("bad.name", ["open"])).toThrow(TypeError)
  })
})
