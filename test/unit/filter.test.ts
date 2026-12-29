import { expect, it, vi } from "vitest"
import { array, collection, mongoshape, objectId, oneOf, string, uuid } from "../../src/index.ts"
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
    {
      $and: [
        {},
        {
          $nor: [{ $and: [{}, { $expr: { $eq: [{ $type: "$note" }, "null"] } }] }],
        },
      ],
    },
    expect.any(Object),
  )
})

it("negates the complete nullable scalar condition and snapshots operator keys once", async () => {
  const find = vi.fn().mockImplementation(() => cursorFor(null))
  const orders = collection("orders", {
    id: objectId("_id"),
    customerId: string("customer_id"),
    note: string().nullable().optional(),
  })
  const bound = mongoshape(driverDb({ find }), { schema: { orders } }).orders

  await bound.find({ note: { $not: { $eq: null, $isNull: true } } }).toArray()
  expect(find).toHaveBeenLastCalledWith(
    {
      $and: [
        {},
        {
          $nor: [
            {
              $and: [{ note: { $eq: null } }, { $expr: { $eq: [{ $type: "$note" }, "null"] } }],
            },
          ],
        },
      ],
    },
    expect.any(Object),
  )

  let keyReads = 0
  const operators = new Proxy(
    { $regex: "memo", $options: "bad" },
    {
      ownKeys(target) {
        keyReads++
        return keyReads === 1 ? Reflect.ownKeys(target) : ["$regex"]
      },
    },
  )
  expect(() => bound.find({ note: operators } as never)).toThrow(
    expect.objectContaining({
      phase: "input",
      path: "note.$options",
    }),
  )
  expect(keyReads).toBe(1)
  expect(() => bound.find({ note: { $not: { $regex: 42 } } } as never)).toThrow(
    expect.objectContaining({ path: "note.$not.$regex", reason: "unsupportedOperator" }),
  )
  expect(() => bound.find({ customerId: { $not: { $regex: 42 } } } as never)).toThrow(
    expect.objectContaining({
      path: "customerId.$not.$regex",
      storedPath: "customer_id.$not.$regex",
      reason: "unsupportedOperator",
    }),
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

it("maps scalar array membership and snapshots the condition for repeated lazy execution", async () => {
  const find = vi.fn().mockImplementation(() => cursorFor(null))
  const orders = collection("orders", {
    id: objectId("_id"),
    tags: array("labels", oneOf(["sale", "vip"])).optional(),
  })
  const bound = mongoshape(driverDb({ find }), { schema: { orders } }).orders
  const values: ("sale" | "vip")[] = ["sale"]
  const filter = { tags: { $in: values } }
  const query = bound.find(filter)
  values[0] = "vip"

  await query.toArray()
  await query.toArray()
  expect(find).toHaveBeenCalledTimes(2)
  expect(find).toHaveBeenNthCalledWith(1, { labels: { $in: ["sale"] } }, expect.any(Object))
  expect(find).toHaveBeenNthCalledWith(2, { labels: { $in: ["sale"] } }, expect.any(Object))
  expect(() => bound.find({ tags: { $nin: ["pending"] } } as never)).toThrow(
    expect.objectContaining({ path: "tags.$nin.0", reason: "typeMismatch" }),
  )
  expect(find).toHaveBeenCalledTimes(2)
})
