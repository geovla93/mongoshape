import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { first } = useDatabase()

it("inserts only the validated possible document and returns its ID", async () => {
  let defaultCalls = 0
  const definition = api.collection("operator_upserts", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    status: api.string().default(() => {
      defaultCalls++
      return "open"
    }),
  })
  const native = first.collection("operator_upserts")
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

  const inserted = await bound.updateOne(
    { customerId: "c1" },
    { $set: { amount: 25 }, $setOnInsert: { status: "open" } },
    { upsert: true },
  )
  expect(inserted).toMatchObject({ matchedCount: 0, modifiedCount: 0, upsertedCount: 1 })
  expect(inserted.upsertedId).toBeInstanceOf(api.ObjectId)
  const insertedId = inserted.upsertedId!
  expect(await native.findOne({ _id: insertedId })).toStrictEqual({
    _id: insertedId,
    customer_id: "c1",
    amount: 25,
    status: "open",
  })

  await native.insertOne({ _id: new api.ObjectId(), customer_id: "c2", amount: 10, status: "old" })
  const matched = await bound.updateOne(
    { customerId: "c2" },
    { $set: { amount: 15 } },
    { upsert: true },
  )
  expect(matched).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
    upsertedCount: 0,
    upsertedId: null,
  })
  expect(defaultCalls).toBe(1)
  expect(await native.findOne({ customer_id: "c2" })).toMatchObject({ status: "old", amount: 15 })
})

it("rejects incomplete and positional upserts before sending a command", async () => {
  const definition = api.collection("operator_upsert_rejections", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    tags: api.array(api.string()),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const updateSpy = vi.spyOn(api.Collection.prototype, "updateOne")
  const error = await validationError(
    bound.updateOne({ amount: { $gt: 10 } }, { $set: { customerId: "c1" } }, { upsert: true }),
  )
  expect(error.reason).toBe("missingField")
  await expect(
    bound.updateOne({ customerId: "c1" }, { $set: { "tags.$[]": "new" } }, { upsert: true }),
  ).rejects.toMatchObject({ reason: "positionalUpsert" })
  expect(updateSpy).not.toHaveBeenCalled()
})
