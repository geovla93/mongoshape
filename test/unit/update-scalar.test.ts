import { expect, it, vi } from "vitest"
import {
  collection,
  mongoshape,
  date,
  decimal128,
  number,
  objectId,
  string,
  object,
} from "../../src/index.ts"
import { Decimal128 } from "mongodb"
import { driverDb } from "../helpers/driver.ts"

const scalarUpdates = collection("scalar-updates", {
  id: objectId("_id"),
  amount: number("total_amount"),
  decimalAmount: decimal128("decimal_amount"),
  updatedAt: date("updated_at"),
  earliestAt: date("earliest_at"),
  label: string(),
  optionalAmount: number().optional(),
  box: object({ value: number("stored_value") }),
  shipping: object("shipping_address", { value: number("shipping_value"), at: date() }).optional(),
})

it("maps numeric multiplication through updateOne", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { scalarUpdates } }).scalarUpdates
  await expect(bound.updateOne({ amount: 10 }, { $mul: { amount: 2 } })).resolves.toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
  })
  expect(updateOne).toHaveBeenCalledExactlyOnceWith(
    { total_amount: 10 },
    { $mul: { total_amount: 2 } },
  )
})

it("maps comparison and current date updates through updateMany", async () => {
  const updateMany = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 2, modifiedCount: 2 })
  const bound = mongoshape(driverDb({ updateMany }), { schema: { scalarUpdates } }).scalarUpdates
  const dateValue = new Date("2026-01-01T00:00:00.000Z")
  const decimalValue = Decimal128.fromString("1.5")
  await expect(
    bound.updateMany(
      {},
      {
        $min: { amount: 4, decimalAmount: decimalValue, earliestAt: dateValue },
        $max: { label: "paid" },
        $currentDate: { updatedAt: { $type: "date" } },
      },
    ),
  ).resolves.toStrictEqual({ matchedCount: 2, modifiedCount: 2 })
  expect(updateMany).toHaveBeenCalledExactlyOnceWith(
    {},
    {
      $min: { total_amount: 4, decimal_amount: decimalValue, earliest_at: dateValue },
      $max: { label: "paid" },
      $currentDate: { updated_at: { $type: "date" } },
    },
  )
})

it("rejects incompatible scalar update operands before driver work", async () => {
  const updateOne = vi.fn()
  const bound = mongoshape(driverDb({ updateOne }), { schema: { scalarUpdates } }).scalarUpdates
  await expect(
    // @ts-expect-error wrong numeric operand
    bound.updateOne({ amount: 1 }, { $mul: { amount: "2" } }),
  ).rejects.toMatchObject({ reason: "typeMismatch", path: "amount" })
  await expect(
    // @ts-expect-error currentDate only accepts date paths
    bound.updateOne({ amount: 1 }, { $currentDate: { amount: true } }),
  ).rejects.toMatchObject({ reason: "unsupportedCurrentDate", path: "amount" })
  await expect(
    bound.updateOne({ amount: 1 }, { $min: { amount: "2" } } as never),
  ).rejects.toMatchObject({ reason: "typeMismatch", path: "amount" })
  await expect(
    bound.updateOne({ amount: 1 }, { $max: { box: { value: 2 } } } as never),
  ).rejects.toMatchObject({ reason: "unsupportedComparison", path: "box" })
  expect(updateOne).not.toHaveBeenCalled()
})

it("validates current-date forms from their own data snapshot", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 0, modifiedCount: 0 })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { scalarUpdates } }).scalarUpdates
  const malformedForms = [
    [{ $type: "timestamp" }, "unsupportedCurrentDate"],
    [{ $type: "date", extra: true }, "unsupportedCurrentDate"],
    [Object.defineProperty({}, "$type", { get: () => "date", enumerable: true }), "invalidInput"],
  ] as const
  for (const [value, reason] of malformedForms) {
    await expect(
      bound.updateOne({ amount: 1 }, { $currentDate: { updatedAt: value } } as never),
    ).rejects.toMatchObject({ reason })
  }
  const snapshot = new Proxy(
    { $type: "date" },
    {
      get: (target, key, receiver) =>
        key === "$type" ? "timestamp" : Reflect.get(target, key, receiver),
    },
  )
  await expect(
    bound.updateOne({ amount: 1 }, { $currentDate: { updatedAt: snapshot } } as never),
  ).resolves.toStrictEqual({ matchedCount: 0, modifiedCount: 0 })
  expect(updateOne).toHaveBeenCalledExactlyOnceWith(
    { total_amount: 1 },
    { $currentDate: { updated_at: { $type: "date" } } },
  )
})

it("maps a guarded nested scalar update and keeps root IDs immutable", async () => {
  const updateOne = vi
    .fn()
    .mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 })
  const bound = mongoshape(driverDb({ updateOne }), { schema: { scalarUpdates } }).scalarUpdates
  await expect(
    bound.updateOne(
      { amount: 1, shipping: { $hasValue: true } },
      { $min: { "shipping.value": 3 } },
    ),
  ).resolves.toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(updateOne).toHaveBeenCalledExactlyOnceWith(
    {
      $and: [{ total_amount: 1 }, { shipping_address: { $exists: true, $ne: null } }],
    },
    { $min: { "shipping_address.shipping_value": 3 } },
  )
  await expect(
    bound.updateOne({ amount: 1 }, { $max: { id: "root-id" } } as never),
  ).rejects.toMatchObject({ reason: "immutableField", path: "id" })
  expect(updateOne).toHaveBeenCalledTimes(1)
})

it("keeps parent guards and cross-operator path conflicts for scalar updates", async () => {
  const updateOne = vi.fn()
  const bound = mongoshape(driverDb({ updateOne }), { schema: { scalarUpdates } }).scalarUpdates
  await expect(
    // @ts-expect-error nested partial updates need a parent value guard
    bound.updateOne({ amount: 1 }, { $min: { "shipping.value": 3 } }),
  ).rejects.toMatchObject({ reason: "unsafeNestedUpdate", path: "shipping.value" })
  await expect(
    bound.updateOne(
      { amount: 1 },
      // @ts-expect-error overlapping operator target
      { $set: { amount: 2 }, $mul: { amount: 3 } },
    ),
  ).rejects.toMatchObject({ reason: "overlappingPath", path: "amount" })
  expect(updateOne).not.toHaveBeenCalled()
})
