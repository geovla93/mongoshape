import { it, expect } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase } from "../helpers/database.ts"

const { first } = useDatabase()

it("keeps IDs while replacements remove omitted declared and undeclared fields", async () => {
  const definition = api.collection("replacement_documents", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.string().default("open"),
    profile: api.object("profile_data", {
      city: api.string(),
      note: api.string().optional(),
    }),
  })
  const native = first.collection("replacement_documents")
  const bound = api.mongoshape(first, { schema: { documents: definition } }).documents
  const id = new api.ObjectId()
  await native.insertOne({
    _id: id,
    customer_id: "c1",
    status: "paid",
    profile_data: { city: "Athens", note: "remove", undeclaredSibling: true },
    legacyValue: 7,
  })
  const updated = await bound.updateOne({ id }, { $set: { "profile.city": "Patras" } })
  expect(updated.modifiedCount).toBe(1)
  expect(await native.findOne({ _id: id })).toMatchObject({
    profile_data: { city: "Patras", note: "remove", undeclaredSibling: true },
    legacyValue: 7,
  })

  await bound.updateOne({ id }, { $set: { profile: { city: "Thessaloniki" } } })
  const parentReplaced = await native.findOne({ _id: id })
  expect(parentReplaced?.profile_data).toStrictEqual({ city: "Thessaloniki" })
  expect(parentReplaced?.legacyValue).toBe(7)

  const replaced = await bound.replaceOne(
    { id },
    { customerId: "c1", status: "open", profile: { city: "Patras" } },
  )
  expect(replaced).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
  expect(await native.findOne({ _id: id })).toStrictEqual({
    _id: id,
    customer_id: "c1",
    status: "open",
    profile_data: { city: "Patras" },
  })
})

it("supports both replacement upsert outcomes without applying insert defaults", async () => {
  let defaultCalls = 0
  const definition = api.collection("replacement_upserts", {
    id: api.string("_id"),
    label: api.string(),
    status: api.string().default(() => {
      defaultCalls++
      return "defaulted"
    }),
    reviewToken: api
      .string()
      .optional()
      .default(() => {
        defaultCalls++
        return "generated"
      }),
  })
  const native = first.collection<{ _id: string; label: string; status: string }>(
    "replacement_upserts",
  )
  const bound = api.mongoshape(first, { schema: { documents: definition } }).documents
  await native.insertOne({ _id: "existing", label: "old", status: "kept" })
  const matched = await bound.replaceOne(
    { id: "existing" },
    { label: "updated", status: "complete" },
    { upsert: true },
  )
  expect(defaultCalls).toBe(0)
  expect(matched).toStrictEqual({
    matchedCount: 1,
    modifiedCount: 1,
    upsertedCount: 0,
    upsertedId: null,
  })
  const inserted = await bound.replaceOne(
    { id: "created" },
    { label: "new", status: "complete" },
    { upsert: true },
  )
  expect(defaultCalls).toBe(0)
  expect(inserted).toMatchObject({ matchedCount: 0, upsertedCount: 1, upsertedId: "created" })
  expect(await native.findOne({ _id: "created" })).toStrictEqual({
    _id: "created",
    label: "new",
    status: "complete",
  })
  expect(defaultCalls).toBe(0)
})

it("generates an ObjectId for replacement upserts, including a declared _id field", async () => {
  const definition = api.collection("generated_replacement_upserts", {
    _id: api.objectId(),
    label: api.string(),
  })
  const native = first.collection("generated_replacement_upserts")
  const bound = api.mongoshape(first, { schema: { documents: definition } }).documents
  const result = await bound.replaceOne(
    { label: "generated" },
    { label: "generated" },
    { upsert: true },
  )
  expect(result.upsertedCount).toBe(1)
  const generatedId = result.upsertedId!
  expect(generatedId).toBeInstanceOf(api.ObjectId)
  expect(await native.findOne({ _id: generatedId })).toStrictEqual({
    _id: generatedId,
    label: "generated",
  })
})

it("requires and preserves a UUID equality on replacement upsert", async () => {
  const definition = api.collection("uuid_replacement_upserts", {
    id: api.uuid("_id"),
    label: api.string(),
  })
  const native = first.collection<{ _id: import("mongodb").UUID; label: string }>(
    "uuid_replacement_upserts",
  )
  const bound = api.mongoshape(first, { schema: { documents: definition } }).documents
  const id = new api.UUID()
  const result = await bound.replaceOne({ id }, { label: "uuid" }, { upsert: true })
  expect(result.upsertedId).toBeInstanceOf(api.UUID)
  expect(result.upsertedId?.toString()).toBe(id.toString())
  expect(await native.findOne({ _id: id } as never)).toStrictEqual({ _id: id, label: "uuid" })
})
