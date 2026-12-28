import { driverDb } from "../helpers/driver.ts"
import { it, describe, expect, vi } from "vitest"
import { ObjectId } from "mongodb"
import * as api from "../../src/index.ts"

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
      driverDb({
        findOne: firstFindOne,
        countDocuments: firstCount,
        distinct: firstDistinct,
      }),
      { schema: { shopOrders: definition } },
    ).shopOrders
    const second = api.mongoshape(
      driverDb({
        findOne: secondFindOne,
        countDocuments: secondCount,
        distinct: secondDistinct,
      }),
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
    expect(firstFindOne.mock.calls[0]![1].projection).toStrictEqual({ legacy_id: 1 })
    expect(secondFindOne.mock.calls[0]![1].projection).toStrictEqual({ legacy_id: 1 })
    await expect(first.countDocuments({ status: "open" })).resolves.toBe(1)
    await expect(second.countDocuments({ status: "open" })).resolves.toBe(0)
    await expect(first.distinct("status", {})).resolves.toStrictEqual(["open"])
    await expect(second.distinct("status", {})).resolves.toStrictEqual(["paid"])
    expect(firstCount.mock.calls[0]![0]).toStrictEqual({ status: "open" })
    expect(secondCount.mock.calls[0]![0]).toStrictEqual({ status: "open" })
    expect(firstDistinct.mock.calls[0]![0]).toBe("status")
    expect(secondDistinct.mock.calls[0]![0]).toBe("status")
  })
})
