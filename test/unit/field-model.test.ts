import { it, describe, expect, vi } from "vitest"
import { ObjectId } from "mongodb"
import * as api from "../../src/index.ts"
import { driverDb } from "../helpers/driver.ts"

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
    const get = vi.fn(function (this: unknown) {
      expect(this).toBe(fields)
      return api.string("order_label")
    })
    Object.defineProperty(fields, "label", { enumerable: true, get })
    const id = new ObjectId()
    const findOne = vi.fn().mockResolvedValue({ _id: id, order_label: "gift" })
    const orders = api.mongoshape(driverDb({ findOne }), {
      schema: { orders: api.collection("orders", fields) },
    }).orders
    expect(get).toHaveBeenCalledTimes(1)
    await expect(orders.findOne({})).resolves.toStrictEqual({ id, label: "gift" })
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe("oneOf choices", () => {
  async function checkStatus(
    status:
      | ReturnType<typeof api.oneOf<"status_text", [string]>>
      | ReturnType<typeof api.oneOf<[string]>>,
    storedName: string,
  ) {
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const orders = api.mongoshape(driverDb({ insertOne }), {
      schema: { orders: api.collection("orders", { id: api.objectId("_id"), status }) },
    }).orders
    const id = new ObjectId()
    await orders.insertOne({ id, status: "open" })
    expect(insertOne.mock.calls[0]![0]).toEqual({ _id: id, [storedName]: "open" })
    await expect(orders.insertOne({ id, status: "paid" })).rejects.toMatchObject({
      reason: "typeMismatch",
      path: "status",
    })
    expect(insertOne).toHaveBeenCalledTimes(1)
  }

  it.each(["status", "status_text"] as const)(
    "retains the first indexed value for %s",
    async (name) => {
      const get = vi.fn().mockReturnValueOnce("open").mockReturnValue("paid")
      const choices = Object.defineProperty(["open"] as [string], "0", { get })
      const status = name === "status" ? api.oneOf(choices) : api.oneOf(name, choices)
      expect(get).toHaveBeenCalledTimes(1)
      await checkStatus(status, name)
      expect(get).toHaveBeenCalledTimes(1)
    },
  )

  it("rejects an invalid first read without retrying", () => {
    const get = vi.fn().mockReturnValueOnce(42).mockReturnValue("open")
    const choices = Object.defineProperty(["open"] as [string], "0", { get })
    expect(() => api.oneOf(choices)).toThrow(TypeError)
    expect(get).toHaveBeenCalledTimes(1)
  })

  it("rejects empty and sparse choices", () => {
    // @ts-expect-error oneOf needs a nonempty tuple
    expect(() => api.oneOf([])).toThrow(TypeError)
    const sparse: string[] = []
    sparse.length = 1
    // @ts-expect-error oneOf needs a nonempty tuple
    expect(() => api.oneOf(sparse)).toThrow(TypeError)
    Object.setPrototypeOf(sparse, ["open"])
    // @ts-expect-error oneOf needs a nonempty tuple
    expect(() => api.oneOf(sparse)).toThrow(TypeError)
  })

  it("uses indexed values even when the iterator returns different choices", async () => {
    const choices: [string] = ["open"]
    choices[Symbol.iterator] = vi.fn(() => ["paid"].values())
    await checkStatus(api.oneOf(choices), "status")
    expect(choices[Symbol.iterator]).not.toHaveBeenCalled()
  })

  it("ignores later mutations", async () => {
    const choices: [string] = ["open"]
    const status = api.oneOf(choices)
    choices[0] = "paid"
    await checkStatus(status, "status")
  })
})
