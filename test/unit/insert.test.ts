import { expect, it, vi } from "vitest"
import { collection, mongoshape, objectId, string } from "../../src/index.ts"
import { driverDb } from "../helpers/driver.ts"

it("validates the last document in a batch before evaluating the first insert default", async () => {
  const defaultStatus = vi.fn(() => "open")
  const orders = collection("orders", {
    id: objectId("_id"),
    customerId: string("customer_id"),
    status: string().default(defaultStatus),
  })
  const insertMany = vi.fn()
  const bound = mongoshape(driverDb({ insertMany }), { schema: { orders } }).orders
  await expect(
    bound.insertMany([
      { customerId: "c1" },
      // @ts-expect-error A JavaScript caller supplied a numeric customer ID.
      { customerId: 42 },
    ]),
  ).rejects.toMatchObject({
    phase: "input",
    rowIndex: 1,
    path: "customerId",
    storedPath: "customer_id",
  })
  expect(defaultStatus).not.toHaveBeenCalled()
  expect(insertMany).not.toHaveBeenCalled()
})
