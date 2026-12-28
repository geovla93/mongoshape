import { ObjectId } from "mongodb"
import { describe, expect, it, vi } from "vitest"
import * as api from "../src/index.ts"

function bind(fields, driver) {
  const orders = api.collection("orders", fields)
  return api.mongoshape({ collection: () => driver }, { schema: { orders } }).orders
}

describe("field maps", () => {
  it("rejects a hidden root field", () => {
    const fields = { id: api.objectId("_id"), label: api.string() }
    Object.defineProperty(fields, "label", { enumerable: false })
    expect(() => api.collection("orders", fields)).toThrow(TypeError)
  })

  it.each([false, true])("rejects a hidden embedded field (stored name: %s)", (named) => {
    const fields = { postalCode: api.string() }
    Object.defineProperty(fields, "postalCode", { enumerable: false })
    expect(() => (named ? api.object("address", fields) : api.object(fields))).toThrow(TypeError)
  })

  it("rejects a hidden getter without invoking it", () => {
    const get = vi.fn(() => api.string())
    const fields = Object.defineProperty({}, "postalCode", { get })
    expect(() => api.object(fields)).toThrow(TypeError)
    expect(get).not.toHaveBeenCalled()
  })

  it("reads an enumerable getter once on a null-prototype field map", async () => {
    const fields = Object.create(null)
    fields.id = api.objectId("_id")
    const get = vi.fn(function () {
      expect(this).toBe(fields)
      return api.string("order_label")
    })
    Object.defineProperty(fields, "label", { enumerable: true, get })
    const id = new ObjectId()
    const findOne = vi.fn().mockResolvedValue({ _id: id, order_label: "gift" })
    const orders = bind(fields, { findOne })
    expect(get).toHaveBeenCalledTimes(1)
    await expect(orders.findOne({})).resolves.toStrictEqual({ id, label: "gift" })
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe("oneOf choices", () => {
  async function checkStatus(status, storedName) {
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const orders = bind({ id: api.objectId("_id"), status }, { insertOne })
    const id = new ObjectId()
    await orders.insertOne({ id, status: "open" })
    expect(insertOne.mock.calls[0][0]).toEqual({ _id: id, [storedName]: "open" })
    await expect(orders.insertOne({ id, status: "paid" })).rejects.toMatchObject({
      reason: "typeMismatch",
      path: "status",
    })
    expect(insertOne).toHaveBeenCalledTimes(1)
  }

  it.each(["status", "status_text"])("retains the first indexed value for %s", async (name) => {
    const get = vi.fn().mockReturnValueOnce("open").mockReturnValue("paid")
    const choices = Object.defineProperty([], "0", { get })
    const status = name === "status" ? api.oneOf(choices) : api.oneOf(name, choices)
    expect(get).toHaveBeenCalledTimes(1)
    await checkStatus(status, name)
    expect(get).toHaveBeenCalledTimes(1)
  })

  it("rejects an invalid first read without retrying", () => {
    const get = vi.fn().mockReturnValueOnce(42).mockReturnValue("open")
    const choices = Object.defineProperty([], "0", { get })
    expect(() => api.oneOf(choices)).toThrow(TypeError)
    expect(get).toHaveBeenCalledTimes(1)
  })

  it("rejects empty and sparse choices", () => {
    expect(() => api.oneOf([])).toThrow(TypeError)
    const sparse = []
    sparse.length = 1
    expect(() => api.oneOf(sparse)).toThrow(TypeError)
    Object.setPrototypeOf(sparse, ["open"])
    expect(() => api.oneOf(sparse)).toThrow(TypeError)
  })

  it("uses indexed values even when the iterator returns different choices", async () => {
    const choices = ["open"]
    choices[Symbol.iterator] = vi.fn(() => ["paid"].values())
    await checkStatus(api.oneOf(choices), "status")
    expect(choices[Symbol.iterator]).not.toHaveBeenCalled()
  })

  it("ignores later mutations", async () => {
    const choices = ["open"]
    const status = api.oneOf(choices)
    choices[0] = "paid"
    await checkStatus(status, "status")
  })
})

describe("sort keys", () => {
  function sortFixture(operation) {
    const names = Array.from({ length: 32 }, (_, i) => (i === 0 ? "first" : `field${i}`))
    const fields = Object.fromEntries(names.map((name, i) => [name, api.number(`stored_${i}`)]))
    const sort = Object.fromEntries(names.map((name, i) => [name, i % 2 ? -1 : 1]))
    const expected = names.map((_, i) => [`stored_${i}`, i % 2 ? -1 : 1])
    const driver =
      operation === "find"
        ? vi.fn(() => ({ next: async () => null, close: async () => {} }))
        : vi.fn().mockResolvedValue(null)
    const orders = bind({ id: api.objectId("_id"), ...fields }, { [operation]: driver })

    async function checkMapped(input) {
      if (operation === "find") {
        const query = orders.find({}, { sort: input })
        expect(driver).not.toHaveBeenCalled()
        await expect(query.toArray()).resolves.toEqual([])
        await expect(query.toArray()).resolves.toEqual([])
      } else {
        await expect(orders.findOne({}, { sort: input })).resolves.toBeNull()
      }
      expect(driver).toHaveBeenCalledTimes(operation === "find" ? 2 : 1)
      for (const [, options] of driver.mock.calls) {
        expect(options.sort).toBeInstanceOf(Map)
        expect([...options.sort.entries()]).toEqual(expected)
      }
    }

    async function checkRejected(input, reason, path = "sort") {
      const error = expect.objectContaining({
        constructor: api.MongoShapeValidationError,
        operation,
        phase: "input",
        reason,
        path,
      })
      if (operation === "find") {
        expect(() => orders.find({}, { sort: input })).toThrow(error)
      } else {
        await expect(orders.findOne({}, { sort: input })).rejects.toThrow(error)
      }
      expect(driver).not.toHaveBeenCalled()
    }

    return { names, sort, checkMapped, checkRejected }
  }

  for (const operation of ["find", "findOne"]) {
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
      const input = new Proxy({ ...sort, id: 1 }, { ownKeys })
      await checkMapped(input)
      expect(ownKeys).toHaveBeenCalledTimes(1)
    })

    it(`${operation} rejects a proxy listing 33 keys first`, async () => {
      const { names, sort, checkRejected } = sortFixture(operation)
      const ownKeys = vi.fn(() => names).mockImplementationOnce(Reflect.ownKeys)
      const input = new Proxy({ ...sort, id: 1 }, { ownKeys })
      await checkRejected(input, "invalidSortWidth")
      expect(ownKeys).toHaveBeenCalledTimes(1)
    })
  }
})

describe("read definitions", () => {
  it("keeps mapped reads scoped to each database and resolves the actual root ID key", async () => {
    const definition = api.collection("orders", {
      orderId: api.objectId("_id"),
      _id: api.string("legacy_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const firstId = new ObjectId()
    const secondId = new ObjectId()
    const firstFindOne = vi.fn().mockResolvedValue({
      _id: firstId,
      legacy_id: "old-1",
      status: "open",
    })
    const secondFindOne = vi.fn().mockResolvedValue({
      _id: secondId,
      legacy_id: "old-2",
      status: "paid",
    })
    const firstCount = vi.fn().mockResolvedValue(1)
    const secondCount = vi.fn().mockResolvedValue(0)
    const firstDistinct = vi.fn().mockResolvedValue(["open"])
    const secondDistinct = vi.fn().mockResolvedValue(["paid"])
    const first = api.mongoshape(
      {
        collection: () => ({
          findOne: firstFindOne,
          countDocuments: firstCount,
          distinct: firstDistinct,
        }),
      },
      { schema: { shopOrders: definition } },
    ).shopOrders
    const second = api.mongoshape(
      {
        collection: () => ({
          findOne: secondFindOne,
          countDocuments: secondCount,
          distinct: secondDistinct,
        }),
      },
      { schema: { shopOrders: definition } },
    ).shopOrders

    await expect(first.findOne({}, { projection: { _id: 1 } })).resolves.toStrictEqual({
      orderId: firstId,
      _id: "old-1",
    })
    await expect(second.findOne({}, { projection: { _id: 1 } })).resolves.toStrictEqual({
      orderId: secondId,
      _id: "old-2",
    })
    expect(firstFindOne.mock.calls[0][1].projection).toStrictEqual({ legacy_id: 1 })
    expect(secondFindOne.mock.calls[0][1].projection).toStrictEqual({ legacy_id: 1 })
    await expect(first.countDocuments({ status: "open" })).resolves.toBe(1)
    await expect(second.countDocuments({ status: "open" })).resolves.toBe(0)
    await expect(first.distinct("status", {})).resolves.toStrictEqual(["open"])
    await expect(second.distinct("status", {})).resolves.toStrictEqual(["paid"])
    expect(firstCount.mock.calls[0][0]).toStrictEqual({ status: "open" })
    expect(secondCount.mock.calls[0][0]).toStrictEqual({ status: "open" })
    expect(firstDistinct.mock.calls[0][0]).toBe("status")
    expect(secondDistinct.mock.calls[0][0]).toBe("status")
  })
})
