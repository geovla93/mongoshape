import { expect, it, vi } from "vitest"
import { collection, mongoshape, number, objectId, string } from "../../src/index.ts"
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
