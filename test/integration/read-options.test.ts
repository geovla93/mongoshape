import { wideSortFixture } from "../helpers/wide-sort.ts"
import { it, expect, beforeEach, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError, spyOnFindOne } from "../helpers/database.ts"

let findOne: ReturnType<typeof spyOnFindOne>
beforeEach(() => {
  findOne = spyOnFindOne()
})
const { first, commands } = useDatabase()

it("keeps caller priority for mapped numeric field names and resolves ties by ID", async () => {
  const definition = api.collection("numeric_sort_names", {
    id: api.objectId("_id"),
    major: api.number("2"),
    minor: api.number("1"),
    label: api.string(),
  })
  const bound = api.mongoshape(first, {
    schema: { numericSortNames: definition },
  }).numericSortNames
  await first.collection("numeric_sort_names").insertMany([
    { _id: new api.ObjectId("000000000000000000000002"), 2: 5, 1: 9, label: "inserted-first" },
    { _id: new api.ObjectId("000000000000000000000001"), 2: 5, 1: 9, label: "id-first" },
    { _id: new api.ObjectId("000000000000000000000000"), 2: 4, 1: 0, label: "lower-major" },
  ])

  const rows = await bound.find({}, { sort: { major: -1, minor: 1, id: 1 } }).toArray()
  expect(rows.map((row) => row.label)).toEqual(["id-first", "inserted-first", "lower-major"])
  const sort = commands.find(
    (event) => event.commandName === "find" && event.command.find === "numeric_sort_names",
  )!.command.sort
  expect([...sort]).toEqual([
    ["2", -1],
    ["1", 1],
    ["_id", 1],
  ])
})

it("maps nested sort paths and returns only the requested page", async () => {
  const definition = api.collection("sorted_order_pages", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number("total_amount"),
    shipping: api.object("shipping_address", {
      postalCode: api.string("postal_code"),
    }),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const native = first.collection("sorted_order_pages")
  await native.insertMany([
    {
      _id: new api.ObjectId("000000000000000000000001"),
      customer_id: "second",
      total_amount: 45,
      shipping_address: { postal_code: "10558" },
    },
    {
      _id: new api.ObjectId("000000000000000000000002"),
      customer_id: "first",
      total_amount: 45,
      shipping_address: { postal_code: "10431" },
    },
    {
      _id: new api.ObjectId("000000000000000000000003"),
      customer_id: "lower",
      total_amount: 30,
      shipping_address: { postal_code: "10671" },
    },
  ])

  const sort = { amount: -1, id: 1 } as const
  const query = bound.find({}, { projection: { id: 0, customerId: 1 }, sort, skip: 1, limit: 1 })
  Object.assign(sort, { amount: 1, shipping: 1 })
  expect(await query.toArray()).toStrictEqual([{ customerId: "first" }])
  expect(await bound.find({}, { skip: 8, limit: 2 }).toArray()).toStrictEqual([])
  expect(await bound.find({}, { skip: 0, limit: 1 }).toArray()).toHaveLength(1)

  await bound.find({}, { sort: { "shipping.postalCode": 1 } }).toArray()
  const nestedSort = commands
    .filter((event) => event.commandName === "find" && event.command.find === "sorted_order_pages")
    .at(-1)!.command.sort
  expect(nestedSort).toStrictEqual(new Map([["shipping_address.postal_code", 1]]))
})

it("limits document sorts to 32 keys", async () => {
  const name = "wide_document_sort"
  const { fields, values, wideSort } = wideSortFixture(api.number)
  const definition = api.collection(name, { id: api.objectId("_id"), ...fields })
  const id = new api.ObjectId()
  await first.collection(name).insertOne({ _id: id, ...values })
  const bound = api.mongoshape(first, { schema: { values: definition } }).values

  await expect(bound.find({}, { sort: wideSort }).toArray()).resolves.toStrictEqual([
    { id, ...values },
  ])
  await expect(bound.findOne({}, { sort: wideSort })).resolves.toStrictEqual({ id, ...values })

  const find = vi.spyOn(api.Collection.prototype, "find")
  findOne.mockClear()
  const sort = { id: 1, ...wideSort }
  // @ts-expect-error invalid sort or paging options
  expect(() => bound.find({}, { sort })).toThrow(
    expect.objectContaining({
      constructor: api.MongoShapeValidationError,
      operation: "find",
      phase: "input",
      path: "sort",
      reason: "invalidSortWidth",
    }),
  )
  // @ts-expect-error invalid sort or paging options
  const error = await validationError(bound.findOne({}, { sort }))
  expect(error).toMatchObject({
    operation: "findOne",
    phase: "input",
    path: "sort",
    reason: "invalidSortWidth",
  })
  expect(find).not.toHaveBeenCalled()
  expect(findOne).not.toHaveBeenCalled()
})

it("rejects malformed sorts and page sizes before driver work", async () => {
  const definition = api.collection("invalid_order_pages", {
    id: api.objectId("_id"),
    amount: api.number(),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }),
    tags: api.array(api.string()),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const find = vi.spyOn(api.Collection.prototype, "find")
  const findOne = vi.spyOn(api.Collection.prototype, "findOne")
  for (const options of [
    { sort: {} },
    { sort: { amount: 0 } },
    { sort: { unknown: 1 } },
    { sort: { shipping: 1 } },
    { sort: { tags: 1 } },
    { sort: { "tags.0": 1 } },
    { skip: -1 },
    { skip: 1.5 },
    { limit: 0 },
    { limit: -1 },
    { limit: 1.5 },
  ]) {
    // @ts-expect-error invalid sort or paging options
    expect(() => bound.find({}, options)).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid sort or paging options
    await expect(bound.findOne({}, options)).rejects.toBeInstanceOf(api.MongoShapeValidationError)
  }
  await expect(bound.find({}, { batchSize: 1 }).toArray()).resolves.toBeDefined()
  // @ts-expect-error batchSize is available only on find.
  await expect(bound.findOne({}, { batchSize: 1 })).rejects.toBeInstanceOf(
    api.MongoShapeValidationError,
  )
  // @ts-expect-error invalid sort or paging options
  await expect(bound.findOne({}, { skip: 1 })).rejects.toBeInstanceOf(api.MongoShapeValidationError)
  // @ts-expect-error invalid sort or paging options
  await expect(bound.findOne({}, { limit: 1 })).rejects.toBeInstanceOf(
    api.MongoShapeValidationError,
  )
  expect(find).toHaveBeenCalledTimes(1)
  expect(findOne).not.toHaveBeenCalled()
})

it("reports the first sort error before reading later accessors on both methods", async () => {
  const definition = api.collection("first_sort_error", {
    id: api.objectId("_id"),
    first: api.number(),
    second: api.number(),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }),
    tags: api.array(api.string()),
  })
  const bound = api.mongoshape(first, { schema: { firstSortError: definition } }).firstSortError
  const sort = { first: 0 }
  Object.defineProperty(sort, "second", {
    enumerable: true,
    get() {
      throw new Error("later accessor")
    },
  })
  const find = vi.spyOn(api.Collection.prototype, "find")
  const findOne = vi.spyOn(api.Collection.prototype, "findOne")

  // @ts-expect-error invalid sort or paging options
  expect(() => bound.find({}, { sort })).toThrow(
    expect.objectContaining({ path: "sort.first", reason: "invalidSortDirection" }),
  )
  // @ts-expect-error invalid sort or paging options
  const firstError = await validationError(bound.findOne({}, { sort }))
  expect(firstError).toMatchObject({
    operation: "findOne",
    phase: "input",
    path: "sort.first",
    reason: "invalidSortDirection",
  })
  expect(firstError).not.toHaveProperty("storedPath")
  // @ts-expect-error invalid sort or paging options
  const scalarError = await validationError(bound.findOne({}, { sort: { shipping: 1 } }))
  expect(scalarError).toMatchObject({
    operation: "findOne",
    phase: "input",
    path: "sort.shipping",
    reason: "unsupportedSort",
    expected: "scalar field path",
    actual: "object",
    storedPath: "shipping_address",
  })
  // @ts-expect-error invalid sort or paging options
  const unchangedArrayError = await validationError(bound.findOne({}, { sort: { tags: 1 } }))
  expect(unchangedArrayError).toMatchObject({
    path: "sort.tags",
    reason: "unsupportedSort",
    expected: "scalar field path",
    actual: "array",
  })
  expect(unchangedArrayError).not.toHaveProperty("storedPath")
  // @ts-expect-error invalid sort or paging options
  const arrayPathError = await validationError(bound.findOne({}, { sort: { "tags.0": 1 } }))
  expect(arrayPathError).toMatchObject({
    path: "sort.tags.0",
    reason: "unsupportedSort",
    storedPath: "tags",
  })
  const accessorSort = {}
  Object.defineProperty(accessorSort, "first", {
    enumerable: true,
    get() {
      return 1
    },
  })
  // @ts-expect-error invalid sort or paging options
  const accessorError = await validationError(bound.findOne({}, { sort: accessorSort }))
  expect(accessorError).toMatchObject({
    operation: "findOne",
    phase: "input",
    path: "sort.first",
    reason: "invalidSort",
    expected: "data property",
    actual: "accessor",
  })
  expect(find).not.toHaveBeenCalled()
  expect(findOne).not.toHaveBeenCalled()
})
