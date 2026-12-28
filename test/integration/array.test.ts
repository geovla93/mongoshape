import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { first } = useDatabase()

it("round-trips optional nullable arrays and mapped embedded document arrays", async () => {
  const definition = api.collection("array-orders", {
    id: api.objectId("_id"),
    tags: api.array(api.string().nullable()).nullable().optional(),
    addresses: api
      .array(
        api
          .object({
            postalCode: api.string("postal_code"),
            country: api.string().default("US"),
            profile: api
              .object({
                details: api.object({ city: api.string() }),
              })
              .optional(),
          })
          .nullable(),
      )
      .nullable(),
    profile: api.object({ details: api.object({ city: api.string() }) }).optional(),
  })
  const bound = api.mongoshape(first, { schema: { arrayOrders: definition } }).arrayOrders
  const input = [
    { tags: ["sale", null], addresses: [{ postalCode: "10100" }, null] },
    { tags: null, addresses: [] },
    { tags: [], addresses: null },
    { addresses: [] },
    { tags: [null], addresses: [] },
    { tags: ["sale"], addresses: [] },
  ]
  const ids = await Promise.all(input.map((value) => bound.insertOne(value)))
  expect(input[0]!.addresses![0]).toEqual({ postalCode: "10100" })
  const rows = await Promise.all(ids.map((id) => bound.findOne({ id })))
  expect(rows[0]).toMatchObject({
    tags: ["sale", null],
    addresses: [{ postalCode: "10100", country: "US" }, null],
  })
  expect(rows[1]).toMatchObject({ tags: null, addresses: [] })
  expect(rows[2]).toMatchObject({ tags: [], addresses: null })
  expect(rows[3]).not.toHaveProperty("tags")
  expect(rows[4]!.tags).toEqual([null])
  expect(rows[5]!.tags).toEqual(["sale"])
  const directRows = await Promise.all(
    ids.map((id) => first.collection("array-orders").findOne({ _id: id })),
  )
  expect(directRows[0]!.tags).toEqual(["sale", null])
  expect(directRows[1]!.tags).toBeNull()
  expect(directRows[2]!.tags).toEqual([])
  expect(Object.hasOwn(directRows[3]!, "tags")).toBe(false)
  expect(directRows[4]!.tags).toEqual([null])
  expect(directRows[5]!.tags).toEqual(["sale"])
  const stored = await first.collection("array-orders").findOne({ _id: ids[0]! })
  expect(stored!.addresses).toEqual([{ postal_code: "10100", country: "US" }, null])
  const rawId = new api.ObjectId()
  await first.collection("array-orders").insertOne({
    _id: rawId,
    addresses: [
      {
        postal_code: "20000",
        country: "GB",
        profile: { details: { city: "Athens", hidden: true }, hidden: true },
        hidden: true,
        deeper: { secret: true },
      },
    ],
    profile: { details: { city: "Athens", hidden: true }, hidden: true },
    hidden: true,
  })
  const clean = await bound.findOne({ id: rawId })
  expect(clean).toEqual({
    id: rawId,
    addresses: [{ postalCode: "20000", country: "GB", profile: { details: { city: "Athens" } } }],
    profile: { details: { city: "Athens" } },
  })
})

it("accepts nullable array elements in bound inserts and rejects whole-array filters", async () => {
  const definition = api.collection("nullable-array-values", {
    id: api.objectId("_id"),
    tags: api.array(api.string().nullable()),
    addresses: api.array(api.object({ postalCode: api.string() }).nullable()),
  })
  const bound = api.mongoshape(first, {
    schema: { nullableArrayValues: definition },
  }).nullableArrayValues
  const mixedId = await bound.insertOne({
    tags: [null, "sale"],
    addresses: [{ postalCode: "x" }, null],
  })
  const onlyNullId = await bound.insertOne({ tags: [null], addresses: [null] })
  const onlyStringId = await bound.insertOne({ tags: ["sale"], addresses: [{ postalCode: "x" }] })
  expect(await bound.findOne({ id: mixedId })).toMatchObject({
    tags: [null, "sale"],
    addresses: [{ postalCode: "x" }, null],
  })
  expect(await bound.findOne({ id: onlyNullId })).toMatchObject({
    tags: [null],
    addresses: [null],
  })
  expect(await bound.findOne({ id: onlyStringId })).toMatchObject({
    tags: ["sale"],
    addresses: [{ postalCode: "x" }],
  })
  // @ts-expect-error whole-array equality filter
  await expect(bound.findOne({ tags: ["sale"] })).rejects.toMatchObject({
    reason: "unsupportedFilter",
    path: "tags",
  })
})

it("rejects malformed returned array elements with matching application and stored paths", async () => {
  const definition = api.collection("malformed-array-orders", {
    id: api.objectId("_id"),
    addresses: api.array(
      "address_list",
      api.object({ postalCode: api.string("postal_code"), country: api.string() }),
    ),
  })
  const bound = api.mongoshape(first, {
    schema: { malformedArrayOrders: definition },
  }).malformedArrayOrders
  const id = new api.ObjectId()
  await first.collection("malformed-array-orders").insertOne({
    _id: id,
    address_list: [
      { postal_code: "10100", country: "US" },
      { postal_code: 42, country: "GB" },
    ],
  })
  const error = await validationError(bound.findOne({ id }))
  expect(error).toMatchObject({
    operation: "findOne",
    phase: "result",
    path: "addresses.1.postalCode",
    storedPath: "address_list.1.postal_code",
    reason: "typeMismatch",
    expected: "string",
    actual: "number",
  })
  expect(error.message).not.toContain("42")
  expect(JSON.stringify(error)).not.toContain("42")
})

it("rejects invalid array structures before defaults or driver calls", async () => {
  let defaults = 0
  const definition = api.collection("array-inputs", {
    id: api.objectId("_id"),
    tags: api.array(api.string().nullable()).optional(),
    strict: api.array(api.string()).nullable(),
    fixed: api.array(api.string()).default(() => {
      defaults++
      return ["ok"]
    }),
  })
  const insertOne = vi.spyOn(api.Collection.prototype, "insertOne")
  const bound = api.mongoshape(first, { schema: { arrayInputs: definition } }).arrayInputs
  const sparse: string[] = []
  sparse[1] = "x"
  for (const input of [
    { tags: undefined },
    { tags: [undefined] },
    { tags: sparse },
    { tags: Object.assign(["ok"], { hidden: true }) },
    { tags: null },
    { strict: [null] },
  ]) {
    // @ts-expect-error malformed array input
    await expect(bound.insertOne(input)).rejects.toBeInstanceOf(api.MongoShapeValidationError)
  }
  expect(defaults).toBe(0)
  expect(insertOne).not.toHaveBeenCalled()
})

it("keeps mapped array-structure errors tied to the stored field path", async () => {
  const definition = api.collection("mapped-array-inputs", {
    id: api.objectId("_id"),
    addresses: api.array("address_list", api.object({ postalCode: api.string("postal_code") })),
  })
  const insertOne = vi.spyOn(api.Collection.prototype, "insertOne")
  const bound = api.mongoshape(first, {
    schema: { mappedArrayInputs: definition },
  }).mappedArrayInputs
  const error = await bound
    .insertOne({ addresses: Object.assign([], { hidden: true }) })
    .catch((value) => value)
  expect(error).toMatchObject({
    phase: "input",
    path: "addresses",
    storedPath: "address_list",
    reason: "invalidArray",
  })
  expect(insertOne).not.toHaveBeenCalled()
})

it("maps defaulted arrays recursively and validates each element before writing", async () => {
  let childFactories = 0
  const definition = api.collection("defaulted-array", {
    id: api.objectId("_id"),
    addresses: api
      .array(
        "address_list",
        api
          .object({
            postalCode: api.string("postal_code"),
            region: api.object({ code: api.string() }).default(() => {
              childFactories++
              return { code: "GR" }
            }),
          })
          .nullable(),
      )
      .default(() => [{ postalCode: "10100" }, null, { postalCode: "20000" }]),
  })
  const insertOne = vi.spyOn(api.Collection.prototype, "insertOne")
  const bound = api.mongoshape(first, { schema: { defaultedArray: definition } }).defaultedArray
  const id = await bound.insertOne({})
  expect(childFactories).toBe(2)
  expect(await first.collection("defaulted-array").findOne({ _id: id })).toEqual({
    _id: id,
    address_list: [
      { postal_code: "10100", region: { code: "GR" } },
      null,
      { postal_code: "20000", region: { code: "GR" } },
    ],
  })
  const invalid = api.collection("invalid-defaulted-array", {
    id: api.objectId("_id"),
    addresses: api
      .array("address_list", api.object({ postalCode: api.string("postal_code") }))
      // @ts-expect-error malformed array input
      .default([{ postalCode: "10100" }, { postalCode: 42 }]),
  })
  const invalidBound = api.mongoshape(first, {
    schema: { invalidDefaultedArray: invalid },
  }).invalidDefaultedArray
  await expect(invalidBound.insertOne({})).rejects.toMatchObject({
    operation: "insertOne",
    phase: "default",
    path: "addresses.1.postalCode",
    storedPath: "address_list.1.postal_code",
    reason: "typeMismatch",
  })
  expect(insertOne).toHaveBeenCalledTimes(1)
})

it("rejects extra keys in array documents before running element defaults", async () => {
  let defaults = 0
  const definition = api.collection("hidden-array-input", {
    id: api.objectId("_id"),
    addresses: api.array(
      api.object({
        postalCode: api.string(),
        country: api.string().default(() => {
          defaults++
          return "US"
        }),
      }),
    ),
  })
  const insertOne = vi.spyOn(api.Collection.prototype, "insertOne")
  const bound = api.mongoshape(first, {
    schema: { hiddenArrayInput: definition },
  }).hiddenArrayInput
  await expect(
    bound.insertOne({
      // @ts-expect-error malformed array input
      addresses: [{ postalCode: "10100" }, { postalCode: "20000", deeper: { hidden: true } }],
    }),
  ).rejects.toMatchObject({
    phase: "input",
    path: "addresses.1.deeper",
    reason: "unknownField",
  })
  expect(defaults).toBe(0)
  expect(insertOne).not.toHaveBeenCalled()
})
