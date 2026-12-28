import { findCursor } from "../helpers/driver.ts"
import { it, expect, vi } from "vitest"
import { api } from "../helpers/installed.ts"
import { useDatabase, validationError } from "../helpers/database.ts"

const { client, first, commands } = useDatabase()

it("maps and validates inclusion, exclusion, and nested read projections", async () => {
  const definition = api.collection("read_projection_orders", {
    key: api.objectId("_id"),
    customerName: api.string("customer_name"),
    amount: api.number(),
    shipping: api
      .object("shipping_address", {
        postalCode: api.string("postal_code"),
      })
      .nullable()
      .optional(),
    tags: api.array(api.string()),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const native = first.collection("read_projection_orders")
  const sortRows = (rows: readonly unknown[]) =>
    rows.toSorted((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
  const completeId = new api.ObjectId()
  const nullAddressId = new api.ObjectId()
  const missingAddressId = new api.ObjectId()
  const invalidAmountId = new api.ObjectId()
  const missingPostalId = new api.ObjectId()
  await native.insertMany([
    {
      _id: completeId,
      customer_name: "Ada",
      amount: 45,
      shipping_address: { postal_code: "10558" },
      tags: ["sale", "new"],
    },
    {
      _id: nullAddressId,
      customer_name: "Lin",
      amount: 30,
      shipping_address: null,
      tags: ["sale"],
    },
    { _id: missingAddressId, customer_name: "Sam", amount: 20, tags: [] },
    {
      _id: invalidAmountId,
      customer_name: "Legacy",
      amount: "45",
      shipping_address: null,
      tags: [],
    },
    {
      _id: missingPostalId,
      customer_name: "No postal code",
      amount: 10,
      shipping_address: {},
      tags: [],
    },
  ])

  const projection = { key: 0, customerName: 1 } as const
  const customerQuery = bound.find({}, { projection })
  Object.assign(projection, { customerName: 0, amount: 1 })
  expect(sortRows(await customerQuery.toArray())).toStrictEqual(
    sortRows([
      { customerName: "Ada" },
      { customerName: "Lin" },
      { customerName: "No postal code" },
      { customerName: "Sam" },
      { customerName: "Legacy" },
    ]),
  )
  const customerCommand = commands.find(
    (event) => event.commandName === "find" && event.command.find === "read_projection_orders",
  )!.command
  expect(customerCommand.projection).toEqual({ _id: 0, customer_name: 1 })
  expect(
    await bound.findOne({ key: completeId }, { projection: { customerName: 1 } }),
  ).toStrictEqual({ key: completeId, customerName: "Ada" })

  const withoutAmount = await bound
    .find({ key: { $ne: missingPostalId } }, { projection: { amount: 0 } })
    .toArray()
  expect(withoutAmount.find((row) => row.customerName === "Ada")).toStrictEqual({
    key: completeId,
    customerName: "Ada",
    shipping: { postalCode: "10558" },
    tags: ["sale", "new"],
  })
  expect(withoutAmount.find((row) => row.customerName === "Lin")).toHaveProperty("shipping", null)
  expect(withoutAmount.find((row) => row.customerName === "Sam")).not.toHaveProperty("shipping")
  expect(await bound.findOne({ key: completeId }, { projection: { amount: 0 } })).toStrictEqual({
    key: completeId,
    customerName: "Ada",
    shipping: { postalCode: "10558" },
    tags: ["sale", "new"],
  })
  expect(await bound.findOne({ key: completeId }, { projection: { tags: 0 } })).toStrictEqual({
    key: completeId,
    customerName: "Ada",
    amount: 45,
    shipping: { postalCode: "10558" },
  })

  const wholeAddress = await bound
    .find({ key: { $ne: missingPostalId } }, { projection: { key: 0, shipping: 1 } })
    .toArray()
  expect(sortRows(wholeAddress)).toStrictEqual(
    sortRows([{ shipping: { postalCode: "10558" } }, { shipping: null }, {}, { shipping: null }]),
  )
  const nestedAddress = await bound
    .find({ key: { $ne: missingPostalId } }, { projection: { key: 0, "shipping.postalCode": 1 } })
    .toArray()
  expect(sortRows(nestedAddress)).toStrictEqual(
    sortRows([{ shipping: { postalCode: "10558" } }, {}, {}, {}]),
  )
  const nestedCommand = commands
    .filter(
      (event) => event.commandName === "find" && event.command.find === "read_projection_orders",
    )
    .at(-1)!.command
  expect(nestedCommand.projection).toStrictEqual({ _id: 0, "shipping_address.postal_code": 1 })
  const nestedExclusion = await bound
    .find({ key: { $ne: invalidAmountId } }, { projection: { "shipping.postalCode": 0 } })
    .toArray()
  expect(sortRows(nestedExclusion)).toStrictEqual(
    sortRows([
      { key: completeId, customerName: "Ada", amount: 45, shipping: {}, tags: ["sale", "new"] },
      { key: nullAddressId, customerName: "Lin", amount: 30, shipping: null, tags: ["sale"] },
      { key: missingAddressId, customerName: "Sam", amount: 20, tags: [] },
      {
        key: missingPostalId,
        customerName: "No postal code",
        amount: 10,
        shipping: {},
        tags: [],
      },
    ]),
  )

  const requiredDefinition = api.collection("read_projection_orders", {
    key: api.objectId("_id"),
    customerName: api.string("customer_name"),
    amount: api.number(),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }).nullable(),
    tags: api.array(api.string()),
  })
  const requiredBound = api.mongoshape(first, {
    schema: { required: requiredDefinition },
  }).required
  expect(
    await requiredBound
      .find(
        { key: { $nin: [invalidAmountId, missingPostalId] } },
        { projection: { key: 0, "shipping.postalCode": 1 } },
      )
      .toArray(),
  ).toStrictEqual([{ shipping: { postalCode: "10558" } }, {}, {}])

  expect(
    await bound
      .find({ key: invalidAmountId }, { projection: { key: 0, customerName: 1 } })
      .toArray(),
  ).toStrictEqual([{ customerName: "Legacy" }])
  const selectAtRuntime = (field: string) =>
    field === "customerName"
      ? ({ key: 0, customerName: 1 } as const)
      : ({ key: 0, amount: 1 } as const)
  expect(
    await bound.find({}, { projection: selectAtRuntime("customerName") }).toArray(),
  ).toHaveLength(5)
  expect(
    await bound
      .find({ key: { $ne: invalidAmountId } }, { projection: selectAtRuntime("amount") })
      .toArray(),
  ).toHaveLength(4)
  const session = client.startSession()
  try {
    await bound.findOne({ key: completeId }, { session, projection: { key: 0, customerName: 1 } })
    const observedFindOne = commands
      .filter(
        (event) =>
          event.commandName === "find" &&
          event.command.find === "read_projection_orders" &&
          event.command.filter?._id?.toString() === completeId.toString(),
      )
      .at(-1)!.command
    expect(observedFindOne.projection).toEqual({ _id: 0, customer_name: 1 })
    expect(observedFindOne.lsid).toStrictEqual(session.id)
  } finally {
    await session.endSession()
  }
  const selectedBadAmount = await validationError(
    bound.findOne({ key: invalidAmountId }, { projection: { key: 0, amount: 1 } }),
  )
  expect(selectedBadAmount).toMatchObject({
    operation: "findOne",
    phase: "result",
    path: "amount",
    expected: "number",
    actual: "string",
  })
  await native.updateOne({ _id: completeId }, { $set: { "shipping_address.postal_code": 10558 } })
  const selectedBadPostal = await validationError(
    bound.find({ key: completeId }, { projection: { key: 0, "shipping.postalCode": 1 } }).toArray(),
  )
  expect(selectedBadPostal).toMatchObject({
    operation: "find",
    phase: "result",
    path: "shipping.postalCode",
    storedPath: "shipping_address.postal_code",
    expected: "string",
    actual: "number",
    rowIndex: 0,
  })
  const requiredMissingPostal = await validationError(
    requiredBound
      .find({ key: missingPostalId }, { projection: { key: 0, "shipping.postalCode": 1 } })
      .toArray(),
  )
  expect(requiredMissingPostal).toMatchObject({
    operation: "find",
    phase: "result",
    path: "shipping.postalCode",
    storedPath: "shipping_address.postal_code",
    reason: "missingField",
    expected: "string",
    actual: "missing",
    rowIndex: 0,
  })
})

it("uses the declared root key for projection modes in find and findOne", async () => {
  const definition = api.collection("projection_root_ids", {
    key: api.objectId("_id"),
    id: api.string(),
    amount: api.number(),
    label: api.string(),
  })
  const bound = api.mongoshape(first, { schema: { values: definition } }).values
  const native = first.collection("projection_root_ids")
  const key = new api.ObjectId()
  await native.insertOne({ _id: key, id: "ordinary-id", amount: 45, label: "keep" })

  const excludedAmount = await bound.find({ key }, { projection: { key: 1, amount: 0 } }).toArray()
  expect(excludedAmount).toStrictEqual([{ key, id: "ordinary-id", label: "keep" }])
  expect(await bound.findOne({ key }, { projection: { key: 1, amount: 0 } })).toStrictEqual({
    key,
    id: "ordinary-id",
    label: "keep",
  })
  expect(await bound.find({ key }, { projection: { key: 1 } }).toArray()).toStrictEqual([{ key }])
  expect(await bound.findOne({ key }, { projection: { key: 1 } })).toStrictEqual({ key })

  const selectedOrdinaryId = await bound.find({ key }, { projection: { key: 0, id: 1 } }).toArray()
  expect(selectedOrdinaryId).toStrictEqual([{ id: "ordinary-id" }])
  expect(await bound.findOne({ key }, { projection: { key: 0, id: 1 } })).toStrictEqual({
    id: "ordinary-id",
  })

  const excludedOrdinaryId = await bound.find({ key }, { projection: { key: 1, id: 0 } }).toArray()
  expect(excludedOrdinaryId).toStrictEqual([{ key, amount: 45, label: "keep" }])
  expect(await bound.findOne({ key }, { projection: { key: 1, id: 0 } })).toStrictEqual({
    key,
    amount: 45,
    label: "keep",
  })

  const nativeIdDefinition = api.collection("projection_native_ids", {
    _id: api.objectId(),
    amount: api.number(),
    label: api.string(),
  })
  const nativeIdBound = api.mongoshape(first, {
    schema: { nativeIds: nativeIdDefinition },
  }).nativeIds
  const nativeId = new api.ObjectId()
  await first
    .collection("projection_native_ids")
    .insertOne({ _id: nativeId, amount: 12, label: "x" })
  expect(
    await nativeIdBound.findOne({ _id: nativeId }, { projection: { _id: 1, amount: 0 } }),
  ).toStrictEqual({ _id: nativeId, label: "x" })
})

it("projects recursive embedded paths while keeping sibling and null shapes", async () => {
  const definition = api.collection("recursive_projection_docs", {
    id: api.objectId("_id"),
    postalCode: api.string().optional(),
    details: api
      .object("details_doc", {
        postalCode: api.string("postal_code").optional(),
        region: api
          .object("region_doc", {
            _id: api.objectId(),
            code: api.string("region_code"),
            label: api.string("region_label"),
          })
          .nullable()
          .optional(),
        note: api.string("note_text").optional(),
      })
      .nullable()
      .optional(),
  })
  const bound = api.mongoshape(first, { schema: { docs: definition } }).docs
  const native = first.collection("recursive_projection_docs")
  await native.insertMany([
    {
      _id: new api.ObjectId(),
      postalCode: "10558",
      details_doc: {
        postal_code: "inner",
        region_doc: {
          _id: new api.ObjectId(),
          region_code: "A",
          region_label: "North",
        },
        note_text: "keep",
      },
    },
    { _id: new api.ObjectId(), details_doc: { region_doc: null } },
    { _id: new api.ObjectId(), details_doc: null },
    { _id: new api.ObjectId() },
  ])
  const sortRows = (rows: readonly unknown[]) =>
    rows.toSorted((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
  const stableRows = (rows: readonly unknown[]) =>
    sortRows(
      rows.map((row) =>
        JSON.parse(
          JSON.stringify(row, (key, value) =>
            key === "id" || key === "_id" ? "stable-id" : value,
          ),
        ),
      ),
    )
  const included = await bound
    .find({}, { projection: { id: 0, "details.region.code": 1 } })
    .toArray()
  expect(sortRows(included)).toStrictEqual(
    sortRows([{ details: { region: { code: "A" } } }, { details: {} }, {}, {}]),
  )
  const siblingAndNested = await bound
    .find({}, { projection: { postalCode: 1, "details.region.code": 1 } })
    .toArray()
  expect(
    sortRows(siblingAndNested.map(({ id: _id, ...row }) => ({ id: "stable-id", ...row }))),
  ).toStrictEqual(
    sortRows([
      { id: "stable-id", postalCode: "10558", details: { region: { code: "A" } } },
      { id: "stable-id", details: {} },
      { id: "stable-id" },
      { id: "stable-id" },
    ]),
  )
  const similarlyNamedPaths = await bound
    .find({}, { projection: { postalCode: 1, "details.postalCode": 1 } })
    .toArray()
  expect(
    sortRows(similarlyNamedPaths.map(({ id: _id, ...row }) => ({ id: "stable-id", ...row }))),
  ).toStrictEqual(
    sortRows([
      { id: "stable-id", postalCode: "10558", details: { postalCode: "inner" } },
      { id: "stable-id", details: {} },
      { id: "stable-id" },
      { id: "stable-id" },
    ]),
  )
  const excluded = await bound.find({}, { projection: { "details.region.code": 0 } }).toArray()
  expect(stableRows(excluded)).toStrictEqual(
    stableRows([
      {
        id: "stable-id",
        postalCode: "10558",
        details: {
          postalCode: "inner",
          region: { _id: "stable-id", label: "North" },
          note: "keep",
        },
      },
      { id: "stable-id", details: { region: null } },
      { id: "stable-id", details: null },
      { id: "stable-id" },
    ]),
  )
})

it("validates a controlled result against the selected projection branch", async () => {
  const definition = api.collection("controlled_projection_orders", {
    id: api.objectId("_id"),
    customerName: api.string("customer_name"),
    amount: api.number(),
  })
  const bound = api.mongoshape(first, { schema: { controlled: definition } }).controlled
  const next = vi.fn().mockResolvedValueOnce({ amount: 15 }).mockResolvedValueOnce(null)
  const close = vi.fn().mockResolvedValue(undefined)
  const findSpy = vi
    .spyOn(api.Collection.prototype, "find")
    .mockReturnValue(findCursor({ next, close }))
  const selectAtRuntime = (field: string) =>
    field === "customerName"
      ? ({ id: 0, customerName: 1 } as const)
      : ({ id: 0, amount: 1 } as const)
  const error = await validationError(
    bound.find({}, { projection: selectAtRuntime("customerName") }).toArray(),
  )
  expect(error).toMatchObject({
    operation: "find",
    phase: "result",
    path: "customerName",
    reason: "missingField",
    actual: "missing",
    rowIndex: 0,
  })
  expect(findSpy.mock.calls[0]![1]!.projection).toEqual({ _id: 0, customer_name: 1 })
  expect(close).toHaveBeenCalledTimes(1)
})

it("rejects malformed, mixed, and overlapping projections before any driver call", async () => {
  const definition = api.collection("invalid_projection_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
    shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }).optional(),
    tags: api.array(api.string()),
  })
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  const findOneSpy = vi.spyOn(api.Collection.prototype, "findOne")
  const findSpy = vi.spyOn(api.Collection.prototype, "find")
  findOneSpy.mockClear()
  findSpy.mockClear()
  for (const projection of [
    {},
    { amount: 2 },
    { customerId: 1, amount: 0 },
    { shipping: 1, "shipping.postalCode": 1 },
    { tags: 1, "tags.0": 0 },
  ]) {
    // @ts-expect-error invalid projection
    expect(() => bound.find({}, { projection })).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid projection
    await expect(bound.findOne({}, { projection })).rejects.toBeInstanceOf(
      api.MongoShapeValidationError,
    )
  }
  const mappedBadFlag = await validationError(
    // @ts-expect-error invalid projection
    bound.findOne({}, { projection: { customerId: 2 } }),
  )
  expect(mappedBadFlag).toMatchObject({
    path: "projection.customerId",
    reason: "invalidProjection",
    actual: "number",
    storedPath: "customer_id",
  })
  const unknownProjection = await validationError(
    // @ts-expect-error invalid projection
    bound.findOne({}, { projection: { unknownField: 1 } }),
  )
  expect(unknownProjection).toMatchObject({
    operation: "findOne",
    phase: "input",
    path: "projection.unknownField",
    reason: "unknownField",
    expected: "declared field path",
    actual: "string",
  })
  const arrayPathProjection = await validationError(
    // @ts-expect-error invalid projection
    bound.findOne({}, { projection: { "tags.0": 1 } }),
  )
  expect(arrayPathProjection).toMatchObject({
    path: "projection.tags.0",
    reason: "unsupportedProjection",
    actual: "array path",
    storedPath: "tags",
  })
  expect(findOneSpy).not.toHaveBeenCalled()
  expect(findSpy).not.toHaveBeenCalled()
})
