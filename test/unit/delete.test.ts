import { expect, it, vi } from "vitest"
import { collection, mongoshape, objectId, string } from "../../src/index.ts"
import { driverDb } from "../helpers/driver.ts"

it("rejects a nonnumeric delete count even when the driver acknowledged the delete", async () => {
  const orders = collection("orders", { id: objectId("_id"), customerId: string("customer_id") })
  const deleteOne = vi.fn().mockResolvedValue({ acknowledged: true, deletedCount: "1" })
  const bound = mongoshape(driverDb({ deleteOne }), { schema: { orders } }).orders
  await expect(bound.deleteOne({ customerId: "c1" })).rejects.toMatchObject({
    operation: "deleteOne",
    phase: "result",
    path: "result.deletedCount",
    reason: "invalidDeleteResult",
  })
  expect(deleteOne).toHaveBeenCalledExactlyOnceWith({ customer_id: "c1" })
})
