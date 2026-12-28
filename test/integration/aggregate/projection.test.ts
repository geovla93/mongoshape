import { aggregateCursor } from "../../helpers/driver.ts"
import { it, expect, vi } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase, validationError } from "../../helpers/database.ts"

const { first } = useDatabase()

it("keeps root ID inclusion modes and maps pipeline projections for the driver", async () => {
  const definition = api.collection("pipeline_id_projection", {
    id: api.objectId("_id"),
    label: api.string(),
    amount: api.number(),
    embedded: api.object({ _id: api.string(), label: api.string() }).optional(),
  })
  const native = first.collection("pipeline_id_projection")
  const id = new api.ObjectId()
  await native.insertOne({
    _id: id,
    label: "kept",
    amount: 8,
    embedded: { _id: "inner", label: "child" },
  })
  const bound = api.mongoshape(first, { schema: { rows: definition } }).rows

  await expect(bound.aggregate().project({ id: 1 }).toArray()).resolves.toStrictEqual([{ id }])
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project({ _id: 1 })).toThrow(api.MongoShapeValidationError)
  await expect(
    bound.aggregate().group({ _id: "$label" }).project({ _id: 1 }).toArray(),
  ).resolves.toStrictEqual([{ _id: "kept" }])
  await expect(
    bound
      .aggregate()
      .group({ _id: "$label", total: { $sum: "$amount" } })
      .project({ _id: 0, id: "$_id", total: 1 })
      .toArray(),
  ).resolves.toStrictEqual([{ id: "kept", total: 8 }])
  await expect(
    bound
      .aggregate()
      .group({ _id: "$label", total: { $sum: "$amount" } })
      .project({ _id: 0, customerId: "$_id", total: 1 })
      .toArray(),
  ).resolves.toStrictEqual([{ customerId: "kept", total: 8 }])
  await expect(bound.aggregate().project({ id: 1, amount: 0 }).toArray()).resolves.toStrictEqual([
    { id, label: "kept", embedded: { _id: "inner", label: "child" } },
  ])
  await expect(bound.aggregate().project({ id: 0, amount: 0 }).toArray()).resolves.toStrictEqual([
    { label: "kept", embedded: { _id: "inner", label: "child" } },
  ])
  const storedIdDefinition = api.collection("pipeline_stored_id_projection", {
    _id: api.objectId(),
    label: api.string(),
    amount: api.number(),
  })
  const storedIdNative = first.collection("pipeline_stored_id_projection")
  const storedId = new api.ObjectId()
  await storedIdNative.insertOne({ _id: storedId, label: "stored", amount: 12 })
  const storedIdBound = api.mongoshape(first, { schema: { rows: storedIdDefinition } }).rows
  await expect(storedIdBound.aggregate().project({ _id: 1 }).toArray()).resolves.toStrictEqual([
    { _id: storedId },
  ])
  await expect(
    storedIdBound.aggregate().project({ _id: 1, amount: 0 }).toArray(),
  ).resolves.toStrictEqual([{ _id: storedId, label: "stored" }])
  await storedIdNative.drop()

  const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
  await bound.aggregate().project({ id: 0, "embedded.label": 1 }).toArray()
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([
    { $project: { _id: 0, "embedded.label": 1 } },
  ])
  await expect(
    bound.aggregate().project({ id: 0, "embedded.label": 1 }).toArray(),
  ).resolves.toStrictEqual([{ embedded: { label: "child" } }])
  await bound
    .aggregate()
    .project({ id: 0, destination: "$embedded" })
    .match({ "destination.label": "child" })
    .toArray()
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([
    { $project: { _id: 0, destination: "$embedded" } },
    { $match: { "destination.label": "child" } },
  ])
  await expect(bound.aggregate().project({ id: 0, embedded: 1 }).toArray()).resolves.toStrictEqual([
    { embedded: { _id: "inner", label: "child" } },
  ])
  const prototypeAliasRows = await bound
    .aggregate()
    .project({ id: 0, ["__proto__"]: "$label" })
    .toArray()
  expect(prototypeAliasRows).toStrictEqual([{ ["__proto__"]: "kept" }])
  expect(Object.hasOwn(prototypeAliasRows[0]!, "__proto__")).toBe(true)
  await native.drop()
})

it("projects a declared legacy _id field", async () => {
  const definition = api.collection("pipeline_legacy_id_projection", {
    id: api.objectId("_id"),
    _id: api.string("legacy"),
    amount: api.number(),
  })
  const native = first.collection("pipeline_legacy_id_projection")
  const id = new api.ObjectId()
  await native.insertOne({ _id: id, legacy: "old-id", amount: 8 })
  const bound = api.mongoshape(first, { schema: { rows: definition } }).rows

  await expect(bound.findOne({}, { projection: { id: 0, _id: 1 } })).resolves.toStrictEqual({
    _id: "old-id",
  })
  const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
  await expect(bound.aggregate().project({ id: 0, _id: 1 }).toArray()).resolves.toStrictEqual([
    { _id: "old-id" },
  ])
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([{ $project: { _id: 0, legacy: 1 } }])
  await expect(bound.aggregate().project({ _id: 1 }).toArray()).resolves.toStrictEqual([
    { id, _id: "old-id" },
  ])
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([{ $project: { legacy: 1 } }])
  await expect(bound.aggregate().project({ _id: 0 }).toArray()).resolves.toStrictEqual([
    { id, amount: 8 },
  ])
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([{ $project: { legacy: 0 } }])

  const projected = bound.aggregate().project({ id: 0 }).project({ _id: 1 })
  const matched = projected.match({ _id: "old-id" })
  await expect(matched.toArray()).resolves.toStrictEqual([{ _id: "old-id" }])
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([
    { $project: { _id: 0 } },
    { $project: { legacy: 1 } },
    { $match: { legacy: "old-id" } },
  ])
  await expect(matched.group({ _id: "$_id" }).toArray()).resolves.toStrictEqual([{ _id: "old-id" }])
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([
    { $project: { _id: 0 } },
    { $project: { legacy: 1 } },
    { $match: { legacy: "old-id" } },
    { $group: { _id: "$legacy" } },
  ])

  aggregate.mockClear()
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project({ _id: "$amount" })).toThrow(
    expect.objectContaining({ path: "project._id", reason: "invalidOutputAlias" }),
  )
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project({ _id: 0, amount: 1 })).toThrow(
    expect.objectContaining({ path: "project", reason: "mixedProjection" }),
  )
  expect(aggregate).not.toHaveBeenCalled()
  await native.drop()
})

it("projects a discarded malformed group key without validating it", async () => {
  const definition = api.collection("pipeline_discarded_key", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
  })
  const native = first.collection("pipeline_discarded_key")
  await native.insertOne({ _id: new api.ObjectId(), amount: 30 })
  const bound = api.mongoshape(first, { schema: { rows: definition } }).rows

  await expect(
    bound
      .aggregate()
      .match({ amount: 30, customerId: { $exists: false } })
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .project({ _id: 0, total: 1 })
      .toArray(),
  ).resolves.toStrictEqual([{ total: 30 }])
  await native.drop()
})

it("copies whole documents, nested values, and arrays through pipeline projections", async () => {
  const definition = api.collection("pipeline_project_copies", {
    id: api.objectId("_id"),
    tags: api.array(api.string()).optional(),
    shipping: api
      .object("shipping_address", { postalCode: api.string("postal_code") })
      .nullable()
      .optional(),
  })
  const native = first.collection("pipeline_project_copies")
  await native.insertMany([
    { _id: new api.ObjectId(), shipping_address: { postal_code: "10558" }, tags: ["vip"] },
    { _id: new api.ObjectId(), shipping_address: null },
    { _id: new api.ObjectId() },
  ])
  const bound = api.mongoshape(first, { schema: { rows: definition } }).rows
  const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")

  const destinations = bound.aggregate().project({ id: 0, destination: "$shipping" })
  const destinationRows = await destinations.toArray()
  expect(destinationRows).toEqual(
    expect.arrayContaining([{ destination: { postalCode: "10558" } }, { destination: null }, {}]),
  )
  expect(
    destinationRows.every((row) => Object.keys(row).every((key) => key === "destination")),
  ).toBe(true)
  await expect(
    destinations.match({ "destination.postalCode": "10558" }).toArray(),
  ).resolves.toStrictEqual([{ destination: { postalCode: "10558" } }])
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([
    { $project: { _id: 0, destination: "$shipping_address" } },
    { $match: { "destination.postal_code": "10558" } },
  ])

  const postalCopies = await bound
    .aggregate()
    .project({ id: 0, postal: "$shipping.postalCode" })
    .toArray()
  expect(postalCopies).toContainEqual({ postal: "10558" })
  expect(postalCopies.filter((row) => !Object.hasOwn(row, "postal"))).toHaveLength(2)
  const nestedExclusionCopies = await bound
    .aggregate()
    .project({ "shipping.postalCode": 0 })
    .project({ id: 0, destination: "$shipping" })
    .toArray()
  expect(nestedExclusionCopies).toEqual(
    expect.arrayContaining([{ destination: {} }, { destination: null }, {}]),
  )
  const arrayCopies = await bound.aggregate().project({ id: 0, savedTags: "$tags" }).toArray()
  expect(arrayCopies.filter((row) => row.savedTags !== undefined)).toStrictEqual([
    { savedTags: ["vip"] },
  ])
  expect(arrayCopies.filter((row) => !Object.hasOwn(row, "savedTags"))).toHaveLength(2)
  const sameNameCopies = await bound
    .aggregate()
    .project({ id: 0, shipping: "$shipping", postal: "$shipping.postalCode" })
    .toArray()
  expect(sameNameCopies).toContainEqual({
    shipping: { postalCode: "10558" },
    postal: "10558",
  })
  expect(sameNameCopies).toContainEqual({ shipping: null })
  expect(sameNameCopies).toContainEqual({})
  const mutableProjection = { id: 0, destination: "$shipping" } as const
  const capturedProjection = bound.aggregate().project(mutableProjection)
  Object.assign(mutableProjection, { destination: "$tags" })
  await capturedProjection.toArray()
  expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([
    { $project: { _id: 0, destination: "$shipping_address" } },
  ])
  await native.drop()
})

it("rejects sibling reads and retained-name collisions before any driver call", () => {
  const definition = api.collection("invalid_pipeline_project", {
    id: api.objectId("_id"),
    amount: api.number(),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }),
  })
  const bound = api.mongoshape(first, { schema: { rows: definition } }).rows
  const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")

  expect(() =>
    bound
      .aggregate()
      // @ts-expect-error invalid projection
      .project({ id: 0, destination: "$shipping", postal: "$destination.postalCode" }),
  ).toThrow(api.MongoShapeValidationError)
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project({ shipping: 1, shipping_address: "$shipping" })).toThrow(
    api.MongoShapeValidationError,
  )
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project({ shipping: 1, "shipping.postalCode": 1 })).toThrow(
    api.MongoShapeValidationError,
  )
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project({ shipping: 1, amount: 0 })).toThrow(
    api.MongoShapeValidationError,
  )
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project({ shipping: 2 })).toThrow(api.MongoShapeValidationError)
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project({ ["$destination"]: "$shipping" })).toThrow(
    api.MongoShapeValidationError,
  )
  const overlappingBranch = (overlap: boolean) =>
    overlap ? { id: 0, shipping: 1, "shipping.postalCode": 1 } : { id: 0, shipping: 1 }
  // @ts-expect-error invalid projection
  expect(() => bound.aggregate().project(overlappingBranch(true))).toThrow(
    api.MongoShapeValidationError,
  )
  expect(aggregate).not.toHaveBeenCalled()
})

it("validates the actual row against a copied nested projection branch", async () => {
  const definition = api.collection("malformed_pipeline_copy", {
    id: api.objectId("_id"),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }).optional(),
  })
  const native = first.collection("malformed_pipeline_copy")
  const id = new api.ObjectId()
  await native.insertOne({ _id: id, shipping_address: { postal_code: 45 } })
  const bound = api.mongoshape(first, { schema: { rows: definition } }).rows

  const error = await validationError(
    bound.aggregate().match({ id }).project({ id: 0, destination: "$shipping" }).toArray(),
  )
  expect(error).toMatchObject({
    operation: "aggregate",
    phase: "result",
    path: "destination.postalCode",
    storedPath: "destination.postal_code",
    reason: "typeMismatch",
    expected: "string",
    actual: "number",
  })
  await native.drop()
})

it("validates results against the selected returned projection alternative", async () => {
  const definition = api.collection("controlled_pipeline_projection", {
    id: api.objectId("_id"),
    customerName: api.string("customer_name"),
    amount: api.number(),
  })
  const bound = api.mongoshape(first, { schema: { rows: definition } }).rows
  const next = vi.fn().mockResolvedValueOnce({ amount: 15 }).mockResolvedValueOnce(null)
  const close = vi.fn().mockResolvedValue(undefined)
  const aggregateSpy = vi
    .spyOn(api.Collection.prototype, "aggregate")
    .mockReturnValue(aggregateCursor({ next, close }))
  const selectAtRuntime = (field: string) =>
    field === "customerName"
      ? ({ id: 0, customerName: 1 } as const)
      : ({ id: 0, amount: 1 } as const)

  const error = await validationError(
    bound.aggregate().project(selectAtRuntime("customerName")).toArray(),
  )
  expect(error).toMatchObject({
    operation: "aggregate",
    phase: "result",
    path: "customerName",
    reason: "missingField",
    actual: "missing",
    rowIndex: 0,
  })
  expect(aggregateSpy.mock.calls[0]?.[0]).toStrictEqual([
    { $project: { _id: 0, customer_name: 1 } },
  ])
  expect(close).toHaveBeenCalledOnce()
})
