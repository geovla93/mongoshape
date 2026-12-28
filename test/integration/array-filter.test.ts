import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase } from "../helpers/database.ts"

const { first, commands } = useDatabase()

it("maps nested application paths and distinguishes missing, null arrays, and null elements", async () => {
  const definition = api.collection("nested-filters", {
    id: api.objectId("_id"),
    shipping: api
      .object("shipping_address", { postalCode: api.string("postal_code") })
      .nullable()
      .optional(),
    addresses: api.array(api.object({ postalCode: api.string("postal_code") })).optional(),
    tags: api.array(api.string().nullable()).nullable().optional(),
    plainTags: api.array(api.string()).optional(),
    note: api.string().nullable().optional(),
  })
  const bound = api.mongoshape(first, { schema: { nestedFilters: definition } }).nestedFilters
  const rows = [
    {},
    { shipping: null, tags: null, note: null },
    { shipping: { postalCode: "10558" }, tags: [] },
    { shipping: { postalCode: "11527" }, tags: [null] },
    {
      shipping: { postalCode: "12548" },
      tags: ["sale"],
      plainTags: ["sale"],
      note: "written",
    },
  ]
  const ids = await Promise.all(rows.map((row) => bound.insertOne(row)))

  expect(await bound.find({ "shipping.postalCode": "10558" }).toArray()).toMatchObject([
    { id: ids[2], shipping: { postalCode: "10558" } },
  ])
  const mapped = commands.find(
    (event) => event.commandName === "find" && event.command.find === "nested-filters",
  )
  expect(mapped!.command.filter).toStrictEqual({ "shipping_address.postal_code": "10558" })
  const savedPostalFilter = { "shipping.postalCode": "10558" }
  const returnedPostalFilter = (postalCode: string) => ({ "shipping.postalCode": postalCode })
  expect(await bound.find(savedPostalFilter).toArray()).toMatchObject([{ id: ids[2] }])
  expect(await bound.find(returnedPostalFilter("11527")).toArray()).toMatchObject([{ id: ids[3] }])
  expect(await bound.find({ shipping: { $hasValue: true } }).toArray()).toHaveLength(3)
  expect(await bound.find({ shipping: { $ne: null } }).toArray()).toHaveLength(3)
  expect((await bound.find({ shipping: null }).toArray()).map((row) => row.id).sort()).toEqual(
    [ids[0], ids[1]].sort(),
  )
  expect(
    (await bound.find({ shipping: { $eq: null } }).toArray()).map((row) => row.id).sort(),
  ).toEqual([ids[0], ids[1]].sort())
  expect(await bound.find({ shipping: { $exists: false, $hasValue: true } }).toArray()).toEqual([])
  expect(await bound.find({ shipping: { $hasValue: true, $exists: false } }).toArray()).toEqual([])
  expect(
    (await bound.find({ shipping: { $isNull: true } }).toArray()).map((row) => row.id),
  ).toEqual([ids[1]])
  expect((await bound.find({ tags: { $exists: false } }).toArray()).map((row) => row.id)).toEqual([
    ids[0],
  ])
  expect((await bound.find({ tags: { $isNull: true } }).toArray()).map((row) => row.id)).toEqual([
    ids[1],
  ])
  expect((await bound.find({ tags: { $contains: null } }).toArray()).map((row) => row.id)).toEqual([
    ids[3],
  ])
  const savedNonNullContains = { tags: { $contains: "sale" } }
  const savedNullContains = { tags: { $contains: null } }
  const returnedContains = (value: string | null) => ({ tags: { $contains: value } })
  expect(await bound.find(savedNonNullContains).toArray()).toMatchObject([{ id: ids[4] }])
  expect(await bound.findOne(savedNonNullContains)).toMatchObject({ id: ids[4] })
  expect(await bound.find(returnedContains(null)).toArray()).toMatchObject([{ id: ids[3] }])
  expect(await bound.findOne(returnedContains(null))).toMatchObject({ id: ids[3] })
  expect(await bound.find(savedNullContains).toArray()).toMatchObject([{ id: ids[3] }])
  expect(await bound.findOne(savedNullContains)).toMatchObject({ id: ids[3] })
  expect(await bound.find(returnedContains("sale")).toArray()).toMatchObject([{ id: ids[4] }])
  expect(await bound.findOne(returnedContains("sale"))).toMatchObject({ id: ids[4] })
  expect(
    (await bound.find({ tags: { $exists: true, $contains: null } }).toArray()).map((row) => row.id),
  ).toEqual([ids[3]])
  expect(await bound.find({ "shipping.postalCode": { $exists: true } }).toArray()).toHaveLength(3)
  const nullOrMissingNote = await bound.find({ note: null }).toArray()
  expect(nullOrMissingNote).toHaveLength(4)
  expect(nullOrMissingNote).toContainEqual(expect.objectContaining({ id: ids[1], note: null }))
  expect(nullOrMissingNote).toContainEqual(expect.objectContaining({ id: ids[0] }))
  expect((await bound.find({ note: { $isNull: true } }).toArray()).map((row) => row.id)).toEqual([
    ids[1],
  ])
  expect(
    (
      await bound
        .find({ $or: [{ tags: { $isNull: true } }, { tags: { $contains: null } }] })
        .toArray()
    )
      .map((row) => row.id)
      .sort(),
  ).toEqual([ids[1], ids[3]].sort())

  const findSpy = vi.spyOn(api.Collection.prototype, "find")
  const findOneSpy = vi.spyOn(api.Collection.prototype, "findOne")
  findOneSpy.mockClear()
  // @ts-expect-error unsupported path or condition
  expect(() => bound.find({ "shipping_address.postal_code": "10558" })).toThrow(
    expect.objectContaining({ reason: "unknownField", path: "shipping_address.postal_code" }),
  )
  // @ts-expect-error unsupported path or condition
  expect(() => bound.find({ "tags.0": null })).toThrow(
    expect.objectContaining({ reason: "unsupportedFilter", path: "tags.0" }),
  )
  // @ts-expect-error unsupported path or condition
  expect(() => bound.find({ tags: { $isNull: false } })).toThrow(
    expect.objectContaining({ reason: "unsupportedOperator", path: "tags.$isNull" }),
  )
  // @ts-expect-error unsupported path or condition
  expect(() => bound.find({ shipping: { $hasValue: false } })).toThrow(
    expect.objectContaining({ reason: "unsupportedOperator", path: "shipping.$hasValue" }),
  )
  // @ts-expect-error invalid array filter
  expect(() => bound.find({ tags: { $contains: 42 } })).toThrow(
    expect.objectContaining({ reason: "typeMismatch", path: "tags.$contains" }),
  )
  const invalidFilters = [
    [
      { addresses: { $contains: { postalCode: "x" } } },
      "addresses.$contains",
      "unsupportedOperator",
    ],
    [{ addresses: { $contains: { $eq: null } } }, "addresses.$contains", "unsupportedOperator"],
    [{ "addresses.postalCode": "x" }, "addresses.postalCode", "unsupportedFilter"],
    [{ "shipping.postal_code": "x" }, "shipping.postal_code", "unknownField"],
    [{ "shipping_address.postal_code": "x" }, "shipping_address.postal_code", "unknownField"],
    [{ "address_list.postal_code": "x" }, "address_list.postal_code", "unknownField"],
    [{ shipping: { postalCode: "x" } }, "shipping", "unsupportedFilter"],
    [{ tags: { $contains: { $gt: "a" } } }, "tags.$contains", "typeMismatch"],
    [{ plainTags: { $contains: null } }, "plainTags.$contains", "typeMismatch"],
  ]
  for (const [badFilter, path, reason] of invalidFilters) {
    // @ts-expect-error invalid array filter
    expect(() => bound.find(badFilter)).toThrow(expect.objectContaining({ path, reason }))
    // @ts-expect-error invalid array filter
    await expect(bound.findOne(badFilter)).rejects.toMatchObject({ path, reason })
  }
  expect(findSpy).not.toHaveBeenCalled()
  expect(findOneSpy).not.toHaveBeenCalled()
})

it("filters mapped arrays by exact length and all requested values", async () => {
  const definition = api.collection("array-membership-filters", {
    id: api.objectId("_id"),
    tags: api
      .array("labels", api.oneOf(["sale", "vip"]).nullable())
      .nullable()
      .optional(),
    stamps: api.array(api.date()).optional(),
  })
  const bound = api.mongoshape(first, { schema: { arrayMembership: definition } }).arrayMembership
  const native = first.collection("array-membership-filters")
  const ids = await Promise.all([
    bound.insertOne({}),
    bound.insertOne({ tags: null }),
    bound.insertOne({ tags: [] }),
    bound.insertOne({ tags: [null] }),
    bound.insertOne({ tags: ["sale"] }),
    bound.insertOne({ tags: ["vip", "sale"] }),
    bound.insertOne({ tags: ["sale", "sale"] }),
  ])
  const malformedId = new api.ObjectId()
  await native.insertOne({ _id: malformedId, labels: "sale" })

  const storedDate = new Date("2026-01-02T03:04:05.000Z")
  const dateId = await bound.insertOne({ stamps: [storedDate] })
  const mutableDate = new Date(storedDate)
  const lazyDateQuery = bound.find({ stamps: { $all: [mutableDate] } })
  mutableDate.setTime(0)
  expect((await lazyDateQuery.toArray()).map((row) => row.id)).toEqual([dateId])

  const filter = { tags: { $all: ["sale", "vip"], $size: 2 } } as const
  expect((await bound.find(filter).toArray()).map((row) => row.id)).toEqual([ids[5]])
  expect(
    commands.find(
      (event) =>
        event.commandName === "find" &&
        event.command.find === "array-membership-filters" &&
        event.command.filter?.labels?.$all?.length === 2,
    )?.command.filter,
  ).toStrictEqual({ labels: { $all: ["sale", "vip"], $size: 2, $type: "array" } })
  expect(
    await bound.updateOne(
      { id: malformedId, tags: { $all: ["sale"] } },
      { $set: { tags: ["vip"] } },
    ),
  ).toMatchObject({ matchedCount: 0, modifiedCount: 0 })
  expect(await bound.deleteOne({ id: malformedId, tags: { $all: ["sale"] } })).toBe(0)
  expect((await bound.find({ tags: { $size: 0 } }).toArray()).map((row) => row.id)).toEqual([
    ids[2],
  ])
  expect(
    (await bound.find({ tags: { $all: ["sale"] } }).toArray()).map((row) => String(row.id)).sort(),
  ).toEqual([ids[4], ids[5], ids[6]].map(String).sort())
  expect(
    (await bound.find({ tags: { $all: ["sale", "sale"] } }).toArray())
      .map((row) => String(row.id))
      .sort(),
  ).toEqual([ids[4], ids[5], ids[6]].map(String).sort())
  expect(await bound.find({ tags: { $size: 2_147_483_647 } }).toArray()).toEqual([])
  expect(
    (
      await bound
        .find({ $or: [{ tags: { $all: ["sale", "vip"], $size: 2 } }, { tags: { $size: 0 } }] })
        .toArray()
    )
      .map((row) => String(row.id))
      .sort(),
  ).toEqual([ids[2], ids[5]].map(String).sort())
  expect(
    (
      await bound
        .aggregate()
        .project({ id: 1, selectedTags: "$tags" })
        .match({ selectedTags: { $all: ["sale", "vip"], $size: 2 } })
        .toArray()
    ).map((row) => row.id),
  ).toEqual([ids[5]])
  expect(await bound.find({ tags: { $all: ["sale"] } }).toArray()).not.toContainEqual(
    expect.objectContaining({ id: malformedId }),
  )

  const callsBeforeInvalid = commands.filter((event) =>
    ["find", "count", "update", "delete"].includes(event.commandName),
  ).length
  for (const size of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648]) {
    expect(() => bound.find({ tags: { $size: size } })).toThrow(
      expect.objectContaining({ path: "tags.$size", reason: "typeMismatch" }),
    )
  }
  await expect(
    // @ts-expect-error invalid array filter
    bound.updateOne({ tags: { $size: -1 } }, { $set: { tags: [] } }),
  ).rejects.toMatchObject({
    path: "tags.$size",
    reason: "typeMismatch",
  })
  // @ts-expect-error invalid array filter
  await expect(bound.deleteOne({ tags: { $size: -1 } })).rejects.toMatchObject({
    path: "tags.$size",
    reason: "typeMismatch",
  })
  const sparse: string[] = []
  sparse.length = 1
  // @ts-expect-error invalid array filter
  expect(() => bound.find({ tags: { $all: sparse } })).toThrow(
    expect.objectContaining({ path: "tags.$all.0", reason: "sparseArray" }),
  )
  // @ts-expect-error invalid array filter
  expect(() => bound.find({ tags: { $all: [] } })).toThrow(
    expect.objectContaining({ path: "tags.$all", reason: "invalidFilter" }),
  )
  const extraKeyList = ["sale"]
  Object.defineProperty(extraKeyList, "extra", { value: true })
  // @ts-expect-error invalid array filter
  expect(() => bound.find({ tags: { $all: extraKeyList } })).toThrow(
    expect.objectContaining({ path: "tags.$all", reason: "invalidArray" }),
  )
  // @ts-expect-error invalid array filter
  expect(() => bound.find({ tags: { $all: [null] } })).toThrow(
    expect.objectContaining({ path: "tags.$all.0", reason: "typeMismatch" }),
  )
  // @ts-expect-error invalid array filter
  expect(() => bound.find({ tags: { $all: ["pending"] } })).toThrow(
    expect.objectContaining({ path: "tags.$all.0", reason: "typeMismatch" }),
  )
  expect(
    commands.filter((event) => ["find", "count", "update", "delete"].includes(event.commandName)),
  ).toHaveLength(callsBeforeInvalid)

  await native.deleteMany({})
})
