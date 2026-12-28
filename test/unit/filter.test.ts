import { expect, it, vi } from "vitest"
import { collection, mongoshape, objectId, string } from "../../src/index.ts"
import { driverDb } from "../helpers/driver.ts"

it("maps each logical filter branch and rejects a nonnumeric count", async () => {
  const orders = collection("orders", { id: objectId("_id"), customerId: string("customer_id") })
  const countDocuments = vi.fn().mockResolvedValue("2")
  const bound = mongoshape(driverDb({ countDocuments }), { schema: { orders } }).orders
  await expect(
    bound.countDocuments({ $or: [{ customerId: "c1" }, { customerId: "c2" }] }),
  ).rejects.toMatchObject({
    operation: "countDocuments",
    phase: "result",
    reason: "typeMismatch",
    expected: "number",
    actual: "string",
  })
  expect(countDocuments).toHaveBeenCalledExactlyOnceWith(
    {
      $or: [{ customer_id: "c1" }, { customer_id: "c2" }],
    },
    expect.any(Object),
  )
})
