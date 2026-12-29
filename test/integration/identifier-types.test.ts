import { it, expect } from "vitest"
import type { UUID } from "mongodb"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { first } = useDatabase()

it("round-trips ObjectId, string and UUID root IDs through single and batch inserts", async () => {
  const objectOrders = api.collection("identifier_object_orders", {
    id: api.objectId("_id"),
    label: api.string(),
  })
  const stringOrders = api.collection("identifier_string_orders", {
    id: api.string("_id"),
    label: api.string(),
  })
  const uuidOrders = api.collection("identifier_uuid_orders", {
    id: api.uuid("_id"),
    label: api.string(),
  })
  const db = api.mongoshape(first, { schema: { objectOrders, stringOrders, uuidOrders } })
  const suppliedObjectId = new api.ObjectId()
  const suppliedStringId = "string-order-one"
  const suppliedUuid = new api.UUID("00112233-4455-6677-8899-aabbccddeeff")

  const generatedObjectId = await db.objectOrders.insertOne({ label: "object-single" })
  const insertedStringId = await db.stringOrders.insertOne({
    id: suppliedStringId,
    label: "string-single",
  })
  const insertedUuid = await db.uuidOrders.insertOne({ id: suppliedUuid, label: "uuid-single" })
  expect(insertedStringId).toBe(suppliedStringId)
  expect(insertedUuid).toStrictEqual(suppliedUuid)

  const objectIds = await db.objectOrders.insertMany([
    { id: suppliedObjectId, label: "object-batch" },
    { label: "object-batch-generated" },
  ])
  const stringIds = await db.stringOrders.insertMany([
    { id: "string-order-two", label: "string-batch" },
  ])
  const uuidIds = await db.uuidOrders.insertMany([
    { id: new api.UUID("10213243-5465-7687-98a9-bacbdcedfe0f"), label: "uuid-batch" },
  ])
  expect(objectIds).toStrictEqual([suppliedObjectId, expect.any(api.ObjectId)])
  expect(stringIds).toStrictEqual(["string-order-two"])
  expect(uuidIds).toStrictEqual([new api.UUID("10213243-5465-7687-98a9-bacbdcedfe0f")])

  expect(await db.objectOrders.findOne({ id: generatedObjectId })).toStrictEqual({
    id: generatedObjectId,
    label: "object-single",
  })
  expect(await db.stringOrders.findOne({ id: suppliedStringId })).toStrictEqual({
    id: suppliedStringId,
    label: "string-single",
  })
  expect(await db.uuidOrders.findOne({ id: suppliedUuid })).toStrictEqual({
    id: suppliedUuid,
    label: "uuid-single",
  })
  expect(await db.objectOrders.findOne({ id: objectIds[0]! })).toStrictEqual({
    id: suppliedObjectId,
    label: "object-batch",
  })
  expect(await db.stringOrders.findOne({ id: stringIds[0]! })).toStrictEqual({
    id: "string-order-two",
    label: "string-batch",
  })
  expect(await db.uuidOrders.findOne({ id: uuidIds[0]! })).toStrictEqual({
    id: uuidIds[0],
    label: "uuid-batch",
  })
  const immutableError = await validationError(
    // @ts-expect-error Root string IDs are immutable through partial updates.
    db.stringOrders.updateOne({ id: suppliedStringId }, { $set: { id: "changed" } }),
  )
  expect(immutableError).toMatchObject({ operation: "updateOne", path: "id" })
  const immutableUuidError = await validationError(
    // @ts-expect-error Root UUID IDs are immutable through partial updates.
    db.uuidOrders.updateOne({ id: suppliedUuid }, { $set: { id: new api.UUID() } }),
  )
  expect(immutableUuidError).toMatchObject({ operation: "updateOne", path: "id" })
  const uuidCountBeforeInvalidBatch = await db.uuidOrders.countDocuments({})
  const missingUuidError = await validationError(
    db.uuidOrders.insertMany([{ label: "missing UUID" }] as never),
  )
  expect(missingUuidError).toMatchObject({ operation: "insertMany", rowIndex: 0, path: "id" })
  expect(await db.uuidOrders.countDocuments({})).toBe(uuidCountBeforeInvalidBatch)
  expect(await db.uuidOrders.findOne({ id: suppliedUuid })).toStrictEqual({
    id: suppliedUuid,
    label: "uuid-single",
  })
})

it("joins required UUID fields by equality", async () => {
  const orders = api.collection("identifier_uuid_join_orders", {
    id: api.uuid("_id"),
  })
  const products = api.collection("identifier_uuid_join_products", {
    id: api.uuid("_id"),
    label: api.string(),
  })
  const db = api.mongoshape(first, { schema: { orders, products } })
  const id = new api.UUID("abcdefab-cdef-abcd-efab-cdefabcdefab")
  await first.collection<{ _id: UUID }>("identifier_uuid_join_orders").insertOne({ _id: id })
  await first.collection<{ _id: UUID; label: string }>("identifier_uuid_join_products").insertOne({
    _id: id,
    label: "matched UUID",
  })

  await expect(
    db.orders
      .aggregate()
      .lookup({
        from: "products",
        localField: "id",
        foreignField: "id",
        as: "matches",
      })
      .toArray(),
  ).resolves.toStrictEqual([
    {
      id,
      matches: [{ id, label: "matched UUID" }],
    },
  ])
})
