import { it, describe, expect, vi } from "vitest"
import * as api from "../../src/index.ts"
import { driverDb, findCursor } from "../helpers/driver.ts"
import { ObjectId } from "mongodb"

describe("undeclared fields", () => {
  const definition = api.collection("orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id").optional(),
  })

  it("keeps the opt-in out of the driver options on every find execution", async () => {
    const find = vi
      .fn()
      .mockImplementation(() => ({ next: async () => null, close: async () => {} }))
    const orders = api.mongoshape(driverDb({ find }), { schema: { orders: definition } }).orders
    const query = orders.find({}, { includeUndeclared: true, sort: { customerId: 1 }, limit: 1 })
    expect(find).not.toHaveBeenCalled()
    await query.toArray()
    await query.toArray()
    expect(find).toHaveBeenCalledTimes(2)
    for (const [, options] of find.mock.calls) {
      expect(options).toMatchObject({ sort: new Map([["customer_id", 1]]), limit: 1 })
      expect(options).not.toHaveProperty("includeUndeclared")
    }
  })

  it.each([
    { includeUndeclared: "true" },
    { includeUndeclared: undefined },
    { includeUndeclared: true, projection: { customerId: 1 } },
  ] as const)("rejects incompatible read options before driver work: %j", async (options) => {
    const find = vi.fn()
    const findOne = vi.fn()
    const orders = api.mongoshape(driverDb({ find, findOne }), {
      schema: { orders: definition },
    }).orders
    const error = expect.objectContaining({
      phase: "input",
      path: "includeUndeclared",
      reason: "invalidOption",
    })
    // @ts-expect-error Invalid options supplied by an untyped caller.
    expect(() => orders.find({}, options)).toThrow(error)
    // @ts-expect-error Invalid options supplied by an untyped caller.
    await expect(orders.findOne({}, options)).rejects.toThrow(error)
    expect(find).not.toHaveBeenCalled()
    expect(findOne).not.toHaveBeenCalled()
  })

  it("includes stored fields for one full read and reserves declared application names", async () => {
    const id = new ObjectId()
    const findOne = vi.fn().mockResolvedValue({
      _id: id,
      customer_id: "c1",
      customerId: "old",
      legacy_ref: "PO-9",
    })
    const orders = api.mongoshape(driverDb({ findOne }), { schema: { orders: definition } }).orders

    const row = await orders.findOne({ id }, { includeUndeclared: true })
    expect(row).toStrictEqual({ id, customerId: "c1", legacy_ref: "PO-9" })
    expect(findOne.mock.calls[0]![1]).not.toHaveProperty("includeUndeclared")
    expect(await orders.findOne({ id })).toStrictEqual({ id, customerId: "c1" })

    findOne.mockResolvedValue({ _id: id, customerId: "old", legacy_ref: "PO-9" })
    expect(await orders.findOne({ id }, { includeUndeclared: true })).toStrictEqual({
      id,
      legacy_ref: "PO-9",
    })
  })

  it("resolves read settings from the query, collection, database and false default", async () => {
    const id = new ObjectId()
    const findOne = vi.fn().mockResolvedValue({ _id: id, customer_id: "c1", legacy_ref: "PO-9" })
    const reusable = api.collection("orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
    })
    const databaseOn = api.mongoshape(driverDb({ findOne }), {
      schema: { orders: reusable },
      includeUndeclared: true,
    }).orders
    const databaseOff = api.mongoshape(driverDb({ findOne }), {
      schema: { orders: reusable },
      includeUndeclared: false,
    }).orders

    await expect(databaseOn.findOne({ id })).resolves.toStrictEqual({
      id,
      customerId: "c1",
      legacy_ref: "PO-9",
    })
    await expect(databaseOff.findOne({ id })).resolves.toStrictEqual({ id, customerId: "c1" })
    await expect(databaseOn.findOne({ id }, { includeUndeclared: false })).resolves.toStrictEqual({
      id,
      customerId: "c1",
    })
    await expect(databaseOff.findOne({ id }, { includeUndeclared: true })).resolves.toStrictEqual({
      id,
      customerId: "c1",
      legacy_ref: "PO-9",
    })

    const collectionOff = api.collection(
      "orders",
      { id: api.objectId("_id"), customerId: api.string("customer_id") },
      { includeUndeclared: false },
    )
    const collectionOffBound = api.mongoshape(driverDb({ findOne }), {
      schema: { orders: collectionOff },
      includeUndeclared: true,
    }).orders
    await expect(collectionOffBound.findOne({ id })).resolves.toStrictEqual({
      id,
      customerId: "c1",
    })
    await expect(
      collectionOffBound.findOne({ id }, { includeUndeclared: true }),
    ).resolves.toStrictEqual({ id, customerId: "c1", legacy_ref: "PO-9" })
  })

  it("captures inherited defaults for saved lazy finds across repeated executions", async () => {
    const id = new ObjectId()
    const find = vi.fn(() => {
      let returned = false
      return findCursor({
        async next() {
          if (returned) return null
          returned = true
          return { _id: id, customer_id: "c1", legacy_ref: "PO-9" }
        },
        async close() {},
      })
    })
    const collectionOn = api.collection("orders", definition.fields, { includeUndeclared: true })
    const collectionOff = api.collection("orders", definition.fields, { includeUndeclared: false })
    const onOverOff = api.mongoshape(driverDb({ find }), {
      schema: { orders: collectionOn },
      includeUndeclared: false,
    }).orders
    const onBindingOptions = {
      schema: { orders: definition },
      includeUndeclared: true,
    }
    const databaseBound = api.mongoshape(driverDb({ find }), onBindingOptions).orders
    onBindingOptions.includeUndeclared = false
    const enabledDefinitionOptions = { includeUndeclared: true }
    const mutatedDefinition = api.collection("mutated", definition.fields, enabledDefinitionOptions)
    enabledDefinitionOptions.includeUndeclared = false
    const definitionBound = api.mongoshape(driverDb({ find }), {
      schema: { orders: mutatedDefinition },
    }).orders
    const offOverOn = api.mongoshape(driverDb({ find }), {
      schema: { orders: collectionOff },
      includeUndeclared: true,
    }).orders
    const inherited = onOverOff.find()
    const withExtra = { id, customerId: "c1", legacy_ref: "PO-9" }

    await expect(inherited.toArray()).resolves.toStrictEqual([withExtra])
    await expect(definitionBound.find().toArray()).resolves.toStrictEqual([withExtra])
    await expect(databaseBound.find().toArray()).resolves.toStrictEqual([withExtra])
    const iterated = []
    for await (const row of inherited) iterated.push(row)
    expect(iterated).toStrictEqual([withExtra])
    await expect(inherited.toArray()).resolves.toStrictEqual([withExtra])

    const options = { includeUndeclared: false }
    const explicitOff = onOverOff.find({}, options)
    options.includeUndeclared = true
    await expect(explicitOff.toArray()).resolves.toStrictEqual([{ id, customerId: "c1" }])
    await expect(offOverOn.find().toArray()).resolves.toStrictEqual([{ id, customerId: "c1" }])
    expect(find).toHaveBeenCalledTimes(7)
  })

  it("does not cache inherited settings on a reusable collection definition", async () => {
    const id = new ObjectId()
    const findOne = vi.fn().mockResolvedValue({ _id: id, customer_id: "c1", legacy_ref: "PO-9" })
    const reusable = api.collection("orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
    })
    const enabled = api.mongoshape(driverDb({ findOne }), {
      schema: { orders: reusable },
      includeUndeclared: true,
    }).orders
    const disabled = api.mongoshape(driverDb({ findOne }), {
      schema: { orders: reusable },
      includeUndeclared: false,
    }).orders

    await expect(enabled.findOne({ id })).resolves.toMatchObject({ legacy_ref: "PO-9" })
    await expect(disabled.findOne({ id })).resolves.toStrictEqual({ id, customerId: "c1" })
    await expect(enabled.findOne({ id })).resolves.toMatchObject({ legacy_ref: "PO-9" })
    expect(findOne.mock.calls).toHaveLength(3)
  })

  it("rejects nonboolean collection and database settings", () => {
    expect(() => {
      // @ts-expect-error Runtime callers can pass an invalid setting.
      api.collection("orders", definition.fields, { includeUndeclared: "true" })
    }).toThrow("includeUndeclared must be a boolean")
    expect(() => {
      // @ts-expect-error Runtime callers can pass an invalid setting.
      api.mongoshape(driverDb({}), { schema: { orders: definition }, includeUndeclared: "true" })
    }).toThrow("includeUndeclared must be a boolean")
  })
})

describe("sort keys", () => {
  function sortFixture(operation: "find" | "findOne") {
    const names = Array.from({ length: 32 }, (_, i) => (i === 0 ? "first" : `field${i}`))
    const fields = Object.fromEntries(
      names.slice(1).map((name, i) => [name, api.number(`stored_${i + 1}`)]),
    )
    const sort = {
      first: 1 as const,
      ...Object.fromEntries(names.slice(1).map((name, i) => [name, i % 2 ? 1 : -1])),
    }
    const expected = names.map((_, i) => [`stored_${i}`, i % 2 ? -1 : 1])
    const driver =
      operation === "find"
        ? vi.fn(() => ({ next: async () => null, close: async () => {} }))
        : vi.fn().mockResolvedValue(null)
    const definition = api.collection("orders", {
      id: api.objectId("_id"),
      first: api.number("stored_0"),
      ...fields,
    })
    const orders = api.mongoshape(driverDb({ [operation]: driver }), {
      schema: { orders: definition },
    }).orders

    async function checkMapped(keys: typeof sort) {
      if (operation === "find") {
        const query = orders.find({}, { sort: keys })
        expect(driver).not.toHaveBeenCalled()
        await expect(query.toArray()).resolves.toEqual([])
        await expect(query.toArray()).resolves.toEqual([])
      } else {
        await expect(orders.findOne({}, { sort: keys })).resolves.toBeNull()
      }
      expect(driver).toHaveBeenCalledTimes(operation === "find" ? 2 : 1)
      for (const [, options] of driver.mock.calls) {
        expect(options.sort).toBeInstanceOf(Map)
        expect([...options.sort.entries()]).toEqual(expected)
      }
    }

    async function checkRejected(input: object, reason: string, path = "sort") {
      const error = expect.objectContaining({
        constructor: api.MongoShapeValidationError,
        operation,
        phase: "input",
        reason,
        path,
      })
      if (operation === "find") {
        // @ts-expect-error invalid sort or paging options
        expect(() => orders.find({}, { sort: input })).toThrow(error)
      } else {
        // @ts-expect-error invalid sort or paging options
        await expect(orders.findOne({}, { sort: input })).rejects.toThrow(error)
      }
      expect(driver).not.toHaveBeenCalled()
    }

    return { names, sort, checkMapped, checkRejected }
  }

  for (const operation of ["find", "findOne"] as const) {
    it(`${operation} rejects an empty sort`, async () => {
      const { checkRejected } = sortFixture(operation)
      await checkRejected({}, "emptySort")
    })

    it(`${operation} maps all 32 sort keys in order`, async () => {
      const { sort, checkMapped } = sortFixture(operation)
      await checkMapped(sort)
    })

    it(`${operation} rejects 33 sort keys`, async () => {
      const { sort, checkRejected } = sortFixture(operation)
      await checkRejected({ ...sort, id: 1 }, "invalidSortWidth")
    })

    it(`${operation} rejects a symbol key`, async () => {
      const { checkRejected } = sortFixture(operation)
      await checkRejected({ [Symbol("first")]: 1 }, "unsupportedKey")
    })

    it(`${operation} rejects an accessor without invoking it`, async () => {
      const { checkRejected } = sortFixture(operation)
      const get = vi.fn(() => 1)
      const input = Object.defineProperty({}, "first", { get, enumerable: true })
      await checkRejected(input, "invalidSort", "sort.first")
      expect(get).not.toHaveBeenCalled()
    })

    it(`${operation} reports an invalid direction before a later accessor`, async () => {
      const { checkRejected } = sortFixture(operation)
      const get = vi.fn(() => 1)
      const input = Object.defineProperty({ first: 0 }, "field1", { get, enumerable: true })
      await checkRejected(input, "invalidSortDirection", "sort.first")
      expect(get).not.toHaveBeenCalled()
    })

    it(`${operation} maps only the 32 keys counted on the first enumeration`, async () => {
      const { names, sort, checkMapped } = sortFixture(operation)
      const ownKeys = vi.fn(Reflect.ownKeys).mockReturnValueOnce(names)
      const input = new Proxy<typeof sort & { id: number }>({ ...sort, id: 1 }, { ownKeys })
      await checkMapped(input)
      expect(ownKeys).toHaveBeenCalledTimes(1)
    })

    it(`${operation} rejects a proxy listing 33 keys first`, async () => {
      const { names, sort, checkRejected } = sortFixture(operation)
      const ownKeys = vi
        .fn(Reflect.ownKeys)
        .mockReturnValue(names)
        .mockImplementationOnce(Reflect.ownKeys)
      const input = new Proxy<typeof sort & { id: number }>({ ...sort, id: 1 }, { ownKeys })
      await checkRejected(input, "invalidSortWidth")
      expect(ownKeys).toHaveBeenCalledTimes(1)
    })
  }
})
