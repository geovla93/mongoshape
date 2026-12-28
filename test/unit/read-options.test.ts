import { it, describe, expect, vi } from "vitest"
import * as api from "../../src/index.ts"
import { driverDb } from "../helpers/driver.ts"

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
