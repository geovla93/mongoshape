import { expect, it, vi } from "vitest"
import { collection, mongoshape, objectId, string, uuid } from "../../src/index.ts"
import { cursorFor, driverDb } from "../helpers/driver.ts"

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

it("rejects a wrong UUID root filter before calling the driver", async () => {
  const findOne = vi.fn()
  const orders = collection("orders", { id: uuid("_id"), label: string() })
  const bound = mongoshape(driverDb({ findOne }), { schema: { orders } }).orders
  await expect(bound.findOne({ id: "not-a-uuid" } as never)).rejects.toMatchObject({
    operation: "findOne",
    phase: "input",
    path: "id",
    reason: "typeMismatch",
    expected: "uuid",
    actual: "string",
  })
  expect(findOne).not.toHaveBeenCalled()
})

it("maps ObjectId ranges, regex patterns, negation, and nor before driver commands", async () => {
  const { ObjectId } = await import("mongodb")
  const lower = new ObjectId("000000000000000000000001")
  const upper = new ObjectId("000000000000000000000002")
  const find = vi.fn().mockImplementation(() => cursorFor(null))
  const countDocuments = vi.fn().mockResolvedValue(0)
  const orders = collection("orders", {
    id: objectId("_id"),
    customerId: string("customer_id"),
    note: string().nullable().optional(),
  })
  const bound = mongoshape(driverDb({ find, countDocuments }), { schema: { orders } }).orders

  await bound.find({ id: { $gte: lower, $lt: upper } }).toArray()
  expect(find).toHaveBeenLastCalledWith({ _id: { $gte: lower, $lt: upper } }, expect.any(Object))
  await bound.find({ customerId: { $regex: "^c", $options: "i" } }).toArray()
  expect(find).toHaveBeenLastCalledWith(
    { customer_id: { $regex: "^c", $options: "i" } },
    expect.any(Object),
  )
  await bound.find({ customerId: { $not: { $eq: "c1" } } }).toArray()
  expect(find).toHaveBeenLastCalledWith(
    { customer_id: { $not: { $eq: "c1" } } },
    expect.any(Object),
  )
  await bound.countDocuments({ $nor: [{ customerId: "c1" }, { note: { $isNull: true } }] })
  expect(countDocuments).toHaveBeenLastCalledWith(
    {
      $nor: [
        { customer_id: "c1" },
        { $and: [{}, { $expr: { $eq: [{ $type: "$note" }, "null"] } }] },
      ],
    },
    expect.any(Object),
  )
  await bound.countDocuments({ note: { $not: { $isNull: true } } })
  expect(countDocuments).toHaveBeenLastCalledWith(
    { $and: [{}, { $expr: { $ne: [{ $type: "$note" }, "null"] } }] },
    expect.any(Object),
  )
})

it("rejects regex flags without a pattern and patterns on non-string fields", () => {
  const find = vi.fn()
  const orders = collection("orders", { id: objectId("_id"), amount: string() })
  const bound = mongoshape(driverDb({ find }), { schema: { orders } }).orders
  expect(() => bound.find({ amount: { $options: "i" } as never })).toThrow(
    expect.objectContaining({ phase: "input", path: "amount.$options" }),
  )
  expect(() => bound.find({ id: { $regex: "^c" } as never })).toThrow(
    expect.objectContaining({ phase: "input", path: "id.$regex" }),
  )
  expect(find).not.toHaveBeenCalled()
})
