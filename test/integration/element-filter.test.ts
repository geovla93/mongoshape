import { it, expect } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase } from "../helpers/database.ts"

const { first, commands } = useDatabase()

it("requires one embedded array element to satisfy every mapped scalar condition", async () => {
  const definition = api.collection("array-element-filters", {
    id: api.objectId("_id"),
    addresses: api
      .array(
        "address_list",
        api.object({
          country: api.oneOf(["GR", "US"]),
          postalCode: api.string("postal_code").nullable().optional(),
          details: api.object("location_details", { code: api.string("location_code") }).optional(),
        }),
      )
      .optional(),
    shipping: api
      .object("shipping_address", { postalCode: api.string("shipping_postal_code") })
      .nullable()
      .optional(),
    tags: api.array("labels", api.string().nullable()).nullable().optional(),
    scores: api.array("score_list", api.number()).optional(),
  })
  const bound = api.mongoshape(first, { schema: { elementOrders: definition } }).elementOrders
  const native = first.collection("array-element-filters")
  const ids = await Promise.all([
    bound.insertOne({
      addresses: [
        { country: "GR", postalCode: "11527", details: { code: "A1" } },
        { country: "US", postalCode: "10558" },
      ],
      tags: ["sale", "vip"],
      scores: [75, 95],
    }),
    bound.insertOne({
      addresses: [
        { country: "GR", postalCode: "10558" },
        { country: "US", postalCode: "10001" },
      ],
      tags: ["sale", "vip"],
      scores: [85],
    }),
    bound.insertOne({ tags: ["sale", "vip"], scores: [70] }),
  ])
  const filter = {
    addresses: { $elemMatch: { country: "GR", postalCode: { $gte: "10558", $lt: "10559" } } },
    tags: { $all: ["sale", "vip"], $size: 2 },
  } as const
  const selected = await bound.find(filter).toArray()
  expect(
    commands.findLast(
      (event) => event.commandName === "find" && event.command.find === "array-element-filters",
    )?.command.filter,
  ).toStrictEqual({
    address_list: { $elemMatch: { country: "GR", postal_code: { $gte: "10558", $lt: "10559" } } },
    labels: { $all: ["sale", "vip"], $size: 2, $type: "array" },
  })
  const direct = await native
    .find({
      address_list: {
        $elemMatch: { country: "GR", postal_code: { $gte: "10558", $lt: "10559" } },
      },
      labels: { $all: ["sale", "vip"], $size: 2, $type: "array" },
    })
    .toArray()
  expect(selected.map((row) => row.id)).toEqual([ids[1]])
  expect(selected[0]?.addresses).toStrictEqual([
    { country: "GR", postalCode: "10558" },
    { country: "US", postalCode: "10001" },
  ])
  expect(selected.map((row) => row.id)).toEqual(direct.map((row) => row._id))
  expect(await bound.countDocuments(filter)).toBe(1)
  expect(await bound.distinct("id", filter)).toEqual([ids[1]])
  expect(await bound.findOne(filter)).toMatchObject({ id: ids[1] })
  expect(
    (await bound.find({ scores: { $elemMatch: { $gte: 80, $lt: 90 } } }).toArray()).map(
      (row) => row.id,
    ),
  ).toEqual([ids[1]])
  expect(
    commands.findLast(
      (event) => event.commandName === "find" && event.command.find === "array-element-filters",
    )?.command.filter,
  ).toStrictEqual({ score_list: { $elemMatch: { $gte: 80, $lt: 90 } } })
  expect(
    (await bound.find({ tags: { $in: ["sale"] } }).toArray()).map((row) => row.id).toSorted(),
  ).toEqual(ids.toSorted())
  expect(await bound.find({ tags: { $in: [] } }).toArray()).toEqual([])
  expect(
    (await bound.find({ tags: { $nin: [] } }).toArray()).map((row) => row.id).toSorted(),
  ).toEqual(ids.toSorted())
  const nullTagsId = await bound.insertOne({ addresses: [], tags: null })
  const missingTagsId = await bound.insertOne({ addresses: [] })
  const nullTagElementId = await bound.insertOne({ addresses: [], tags: [null] })
  const emptyTagsId = await bound.insertOne({ addresses: [], tags: [] })
  expect(
    (await bound.find({ tags: { $nin: ["sale"] } }).toArray()).map((row) => row.id).toSorted(),
  ).toEqual([nullTagsId, missingTagsId, nullTagElementId, emptyTagsId].toSorted())
  expect(
    (await bound.find({ tags: { $in: [null] } }).toArray()).map((row) => row.id).toSorted(),
  ).toEqual([nullTagsId, missingTagsId, nullTagElementId].toSorted())
  expect(
    (await bound.find({ tags: { $elemMatch: { $in: [null] } } }).toArray())
      .map((row) => row.id)
      .toSorted(),
  ).toEqual([nullTagElementId])
  expect(
    (await bound.find({ tags: { $elemMatch: { $nin: [null] } } }).toArray())
      .map((row) => row.id)
      .toSorted(),
  ).toEqual([ids[0], ids[1], ids[2]].toSorted())
  expect(
    (await bound.find({ tags: { $elemMatch: { $regex: "^s", $options: "i" } } }).toArray())
      .map((row) => row.id)
      .toSorted(),
  ).toEqual(ids.toSorted())
  expect(
    (await bound.find({ tags: { $elemMatch: { $not: { $eq: "sale" } } } }).toArray())
      .map((row) => row.id)
      .toSorted(),
  ).toEqual([...ids, nullTagElementId].toSorted())
  expect(
    (await bound.find({ addresses: { $elemMatch: { postalCode: { $exists: true } } } }).toArray())
      .map((row) => row.id)
      .toSorted(),
  ).toEqual([ids[0], ids[1]].toSorted())
  const logicalElementFilter = {
    addresses: {
      $elemMatch: {
        $and: [
          {
            $or: [
              { country: { $in: ["GR"] }, "details.code": "A1" },
              { country: { $nin: ["US"] }, postalCode: { $in: ["10558", "11527"] } },
            ],
          },
          { $nor: [{ country: "US" }] },
        ],
      },
    },
  } as const
  expect(
    (await bound.find(logicalElementFilter).toArray()).map((row) => row.id).toSorted(),
  ).toEqual([ids[0], ids[1]].toSorted())
  expect(
    commands.findLast(
      (event) => event.commandName === "find" && event.command.find === "array-element-filters",
    )?.command.filter,
  ).toStrictEqual({
    address_list: {
      $elemMatch: {
        $and: [
          {
            $or: [
              { country: { $in: ["GR"] }, "location_details.location_code": "A1" },
              { country: { $nin: ["US"] }, postal_code: { $in: ["10558", "11527"] } },
            ],
          },
          { $nor: [{ country: "US" }] },
        ],
      },
    },
  })
  expect(
    (await bound.find({ tags: { $contains: "sale", $all: ["sale", "vip"], $size: 2 } }).toArray())
      .map((row) => row.id)
      .toSorted(),
  ).toEqual([ids[0], ids[1], ids[2]].toSorted())
  expect(
    await bound.find({ tags: { $contains: "missing", $all: ["sale", "vip"], $size: 2 } }).toArray(),
  ).toEqual([])
  let elementOwnKeysCalls = 0
  const changingElement = new Proxy({ country: "GR" } as const, {
    ownKeys(target) {
      elementOwnKeysCalls += 1
      return elementOwnKeysCalls === 1 ? Reflect.ownKeys(target) : []
    },
  })
  expect(
    (await bound.find({ addresses: { $elemMatch: changingElement } }).toArray())
      .map((row) => row.id)
      .toSorted(),
  ).toEqual([ids[0], ids[1]].toSorted())
  expect(elementOwnKeysCalls).toBe(1)
  expect(
    (
      await bound
        .find({ $or: [{ addresses: { $elemMatch: { postalCode: null } } }, { id: ids[2] }] })
        .toArray()
    ).map((row) => row.id),
  ).toEqual([ids[2]])
  expect(
    (
      await bound
        .aggregate()
        .project({ id: 1, copiedAddresses: "$addresses" })
        .match({ copiedAddresses: { $elemMatch: { country: "GR", postalCode: "10558" } } })
        .toArray()
    )
      .map((row) => String(row.id))
      .toSorted(),
  ).toEqual([ids[1]].map(String))
  const explicitNullPostalId = await bound.insertOne({
    addresses: [{ country: "GR", postalCode: null }],
    tags: [],
  })
  const missingPostalId = await bound.insertOne({ addresses: [{ country: "US" }], tags: [] })
  expect(
    (await bound.find({ addresses: { $elemMatch: { postalCode: null } } }).toArray())
      .map((row) => String(row.id))
      .toSorted(),
  ).toEqual([explicitNullPostalId, missingPostalId].map(String).toSorted())
  expect(
    (await bound.find({ addresses: { $elemMatch: { postalCode: { $in: [null] } } } }).toArray())
      .map((row) => String(row.id))
      .toSorted(),
  ).toEqual([explicitNullPostalId, missingPostalId].map(String).toSorted())

  const invalidFilters = [
    [
      { addresses: { $elemMatch: { $or: [{}] } } },
      "addresses.$elemMatch.$or.0",
      "invalidFilter",
      "address_list.$elemMatch.$or.0",
    ],
    [
      { tags: { $elemMatch: { $options: "i" } } },
      "tags.$elemMatch.$options",
      "unsupportedOperator",
      "labels.$elemMatch.$options",
    ],
    [{ tags: { $elemMatch: "sale" } }, "tags.$elemMatch", "invalidFilter", "labels.$elemMatch"],
    [
      { tags: { $elemMatch: { $not: { $isNull: true } } } },
      "tags.$elemMatch.$not.$isNull",
      "unsupportedOperator",
      "labels.$elemMatch.$not.$isNull",
    ],
    [
      { scores: { $elemMatch: { $regex: "^8" } } },
      "scores.$elemMatch.$regex",
      "unsupportedOperator",
      "score_list.$elemMatch.$regex",
    ],
    [
      { addresses: { $elemMatch: { postalCode: { $exists: "yes" } } } },
      "addresses.$elemMatch.postalCode.$exists",
      "typeMismatch",
      "address_list.$elemMatch.postal_code.$exists",
    ],
    [
      { addresses: { $elemMatch: {} } },
      "addresses.$elemMatch",
      "invalidFilter",
      "address_list.$elemMatch",
    ],
    [
      { addresses: { $elemMatch: { country: "GR", typo: true } } },
      "addresses.$elemMatch.typo",
      "unknownField",
      undefined,
    ],
    [
      { addresses: { $elemMatch: { postal_code: "10558" } } },
      "addresses.$elemMatch.postal_code",
      "unknownField",
      undefined,
    ],
    [
      { addresses: { $elemMatch: { postalCode: { $eq: "10558", $in: [42] } } } },
      "addresses.$elemMatch.postalCode.$in.0",
      "typeMismatch",
      "address_list.$elemMatch.postal_code.$in.0",
    ],
    [
      { addresses: { $elemMatch: { postalCode: { $eq: "10558", typo: true } } } },
      "addresses.$elemMatch.postalCode.typo",
      "unsupportedOperator",
      "address_list.$elemMatch.postal_code.typo",
    ],
    [{ tags: { $all: ["sale", "vip", 42] } }, "tags.$all.2", "typeMismatch", "labels.$all.2"],
    [{ tags: { $in: ["sale", 42] } }, "tags.$in.1", "typeMismatch", "labels.$in.1"],
    [
      { tags: { $elemMatch: { country: "GR" } } },
      "tags.$elemMatch.country",
      "unsupportedOperator",
      "labels.$elemMatch.country",
    ],
    [
      { addresses: { $contains: "GR" } },
      "addresses.$contains",
      "unsupportedOperator",
      "address_list.$contains",
    ],
    [
      { addresses: { $contains: "GR", $elemMatch: { country: "GR" } } },
      "addresses.$contains",
      "unsupportedOperator",
      "address_list.$contains",
    ],
  ]
  for (const [invalid, path, reason, storedPath] of invalidFilters) {
    const expected = { operation: "find", phase: "input", path, reason }
    if (storedPath !== undefined) Object.assign(expected, { storedPath })
    // @ts-expect-error invalid element condition
    expect(() => bound.find(invalid)).toThrow(expect.objectContaining(expected))
    const asyncExpected = { ...expected, operation: "findOne" }
    // @ts-expect-error invalid element condition
    await expect(bound.findOne(invalid)).rejects.toMatchObject(asyncExpected)
  }
  const savedAllWithExtra = ["sale", "vip"]
  Object.defineProperty(savedAllWithExtra, "unexpected", { value: true, enumerable: true })
  // @ts-expect-error invalid element condition
  expect(() => bound.find({ tags: { $all: savedAllWithExtra } })).toThrow(
    expect.objectContaining({ path: "tags.$all", reason: "invalidArray" }),
  )
  const copied = { addresses: { $elemMatch: { country: "GR", postalCode: "10558" } } } as const
  expect((await bound.find(copied).toArray()).map((row) => row.id)).toEqual([ids[1]])
  const invalidAlternative = {
    $elemMatch: { country: "GR", postalCode: { $eq: "10558", $in: [42] } },
  }
  // @ts-expect-error invalid element condition
  expect(() => bound.find({ addresses: invalidAlternative })).toThrow(
    expect.objectContaining({
      path: "addresses.$elemMatch.postalCode.$in.0",
      reason: "typeMismatch",
    }),
  )
  await expect(
    bound.updateOne(
      { addresses: { $elemMatch: { country: "GR", postalCode: "10558" } } },
      // @ts-expect-error missing shipping condition
      { $set: { "shipping.postalCode": "10558" } },
    ),
  ).rejects.toMatchObject({ path: "shipping.postalCode", reason: "unsafeNestedUpdate" })
  await native.deleteMany({})
  const writeIds = await Promise.all([
    bound.insertOne({
      addresses: [
        { country: "GR", postalCode: "11527" },
        { country: "US", postalCode: "10558" },
      ],
      tags: ["sale"],
    }),
    bound.insertOne({
      addresses: [
        { country: "GR", postalCode: "10558" },
        { country: "US", postalCode: "10001" },
      ],
      tags: ["sale"],
    }),
    bound.insertOne({
      addresses: [
        { country: "GR", postalCode: "10558" },
        { country: "US", postalCode: "10001" },
      ],
      tags: ["sale"],
    }),
  ])
  const writeFilter = {
    addresses: { $elemMatch: { country: "GR", postalCode: "10558" }, $size: 2 },
  } as const
  await expect(bound.updateMany(writeFilter, { $set: { tags: ["ready"] } })).resolves.toMatchObject(
    {
      matchedCount: 2,
      modifiedCount: 2,
    },
  )
  expect(await native.findOne({ _id: writeIds[0] })).toMatchObject({ labels: ["sale"] })
  expect(await native.findOne({ _id: writeIds[1] })).toMatchObject({ labels: ["ready"] })
  expect(await native.findOne({ _id: writeIds[2] })).toMatchObject({ labels: ["ready"] })
  await expect(
    bound.updateOne(writeFilter, { $set: { tags: ["updated"] } }),
  ).resolves.toMatchObject({ matchedCount: 1, modifiedCount: 1 })
  expect(await bound.deleteOne(writeFilter)).toBe(1)
  expect(await bound.deleteMany(writeFilter)).toBe(1)
  expect(await native.findOne({ _id: writeIds[0] })).not.toBeNull()
  expect(await native.countDocuments({ _id: { $in: [writeIds[1], writeIds[2]] } })).toBe(0)
  await native.deleteMany({})
})
