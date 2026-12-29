import { it, expect } from "vitest"
import * as api from "../../src/index.ts"
import { MongoClient } from "mongodb"

it("keeps lookup top-level and facet restrictions intact through property descriptors", async () => {
  const local = api.collection("lookup_top_level_local", {
    id: api.objectId("_id"),
    details: api.object({ code: api.string() }),
  })
  const foreign = api.collection("lookup_top_level_foreign", {
    id: api.objectId("_id"),
    details: api.object({ code: api.string() }),
  })
  const client = new MongoClient("mongodb://127.0.0.1:27017")
  const bound = api.mongoshape(client.db(), { schema: { local, foreign } }).local
  expect(() =>
    // @ts-expect-error lookup keys must be top-level fields
    bound.aggregate().lookup({
      from: "foreign",
      localField: "details.code",
      foreignField: "details.code",
      as: "matches",
    }),
  ).toThrow(api.MongoShapeValidationError)
  expect(() =>
    // @ts-expect-error lookup keys must be top-level fields
    bound.aggregate().lookup({
      from: "foreign",
      localField: "_id.component",
      foreignField: "details.code",
      as: "matches",
    }),
  ).toThrow(api.MongoShapeValidationError)
  expect(() =>
    // @ts-expect-error lookup keys must be top-level fields
    bound.aggregate().lookup({
      from: "foreign",
      localField: "id",
      foreignField: "details.code",
      as: "matches",
    }),
  ).toThrow(api.MongoShapeValidationError)

  const report = bound.aggregate().facet({
    rows: (branch) => {
      expect(Object.getOwnPropertyDescriptor(branch, "facet")).toBeUndefined()
      expect(Object.getOwnPropertyDescriptor(branch, "toArray")).toBeUndefined()
      expect(Reflect.ownKeys(branch)).not.toContain("facet")
      expect(Object.getOwnPropertyDescriptors(branch)).not.toHaveProperty("facet")
      const limit = Object.getOwnPropertyDescriptor(branch, "limit")?.value
      expect(typeof limit).toBe("function")
      return limit(1)
    },
  })
  expect(report).toBeDefined()
  await client.close()
})

it("accepts UUID equality joins and rejects mixed identifier kinds", () => {
  const local = api.collection("uuid_lookup_local", {
    id: api.uuid("_id"),
    foreignId: api.uuid("foreign_id"),
  })
  const uuidForeign = api.collection("uuid_lookup_uuid_foreign", {
    id: api.string("_id"),
    foreignId: api.uuid("foreign_id"),
  })
  const stringForeign = api.collection("uuid_lookup_string_foreign", {
    id: api.string("_id"),
    foreignId: api.string("foreign_id"),
  })
  const client = new MongoClient("mongodb://127.0.0.1:27017")
  const bound = api.mongoshape(client.db(), { schema: { local, uuidForeign, stringForeign } }).local
  expect(() =>
    bound.aggregate().lookup({
      from: "uuidForeign",
      localField: "foreignId",
      foreignField: "foreignId",
      as: "matches",
    }),
  ).not.toThrow()
  expect(() =>
    // @ts-expect-error UUID and string join fields must have the same kind.
    bound.aggregate().lookup({
      from: "stringForeign",
      localField: "foreignId",
      foreignField: "foreignId",
      as: "matches",
    }),
  ).toThrow(api.MongoShapeValidationError)
  void client.close()
})
