import type { AggregateOptions, Collection, Document } from "mongodb"
import { it, expect, vi } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase } from "../../helpers/database.ts"

const { client, first: database } = useDatabase()

it("joins mapped collections on the originating binding and preserves every parent", async () => {
  const orders = api.collection("lookup_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
  })
  const customers = api.collection("lookup_customers", {
    id: api.objectId("_id"),
    code: api.string("customer_code"),
    managerId: api.objectId("manager_id"),
    name: api.string("display_name"),
  })
  const schema = { shopOrders: orders, shopCustomers: customers }
  const bound = api.mongoshape(database, { schema })
  const secondDatabase = client.db(`mongoshape_lookup_${new api.ObjectId().toHexString()}`)
  Object.assign(schema, {
    shopCustomers: api.collection("mutated_customers", {
      id: api.objectId("_id"),
      code: api.string("wrong_code"),
      name: api.string(),
    }),
  })
  const orderIds = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  const customerIds = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  await database.collection("lookup_orders").insertMany([
    { _id: orderIds[0], customer_id: "none" },
    { _id: orderIds[1], customer_id: "one" },
    { _id: orderIds[2], customer_id: "many" },
  ])
  await database.collection("lookup_customers").insertMany([
    {
      _id: customerIds[0],
      customer_code: "one",
      manager_id: customerIds[0],
      display_name: "Ada",
    },
    {
      _id: customerIds[1],
      customer_code: "many",
      manager_id: customerIds[0],
      display_name: "Lin",
    },
    {
      _id: customerIds[2],
      customer_code: "many",
      manager_id: customerIds[0],
      display_name: "Grace",
    },
  ])
  const pipelines: {
    collection: string
    pipeline: Document[] | undefined
    options: AggregateOptions | undefined
  }[] = []
  const nativeAggregate = api.Collection.prototype.aggregate
  const aggregateSpy = vi.spyOn(api.Collection.prototype, "aggregate").mockImplementation(function (
    this: Collection,
    pipeline,
    ...args
  ) {
    pipelines.push({ collection: this.collectionName, pipeline, options: args[0] })
    return nativeAggregate.call(this, pipeline, ...args)
  })
  const session = client.startSession()
  try {
    const saved = {
      from: "shopCustomers",
      localField: "customerId",
      foreignField: "code",
      as: "matches",
    } as const
    const parent = bound.shopOrders.aggregate({ session })
    const joined = parent.lookup(saved)
    Object.assign(saved, { from: "mutated", localField: "bad" })
    const rows = await joined.toArray()
    const nativeRows = await nativeAggregate
      .call(database.collection("lookup_orders"), [
        {
          $lookup: {
            from: "lookup_customers",
            localField: "customer_id",
            foreignField: "customer_code",
            as: "matches",
          },
        },
      ])
      .toArray()
    expect(rows).toStrictEqual(
      nativeRows.map(({ _id, customer_id, matches }) => ({
        id: _id,
        customerId: customer_id,
        matches: (matches as Document[]).map(
          ({
            _id: customerId,
            customer_code: code,
            manager_id: managerId,
            display_name: name,
          }) => ({
            id: customerId,
            code,
            managerId,
            name,
          }),
        ),
      })),
    )
    expect(rows.map(({ matches }) => matches.length)).toStrictEqual([0, 1, 2])
    expect(rows.map(({ id }) => id)).toStrictEqual(orderIds)
    expect(rows[1]!.matches[0]!.id).toStrictEqual(customerIds[0])
    expect(pipelines[0]).toStrictEqual({
      collection: "lookup_orders",
      pipeline: [
        {
          $lookup: {
            from: "lookup_customers",
            localField: "customer_id",
            foreignField: "customer_code",
            as: "matches",
          },
        },
      ],
      options: expect.objectContaining({ session }),
    })
    expect(pipelines).toHaveLength(1)
    expect(await parent.toArray()).toHaveLength(3)
    expect(pipelines).toHaveLength(2)
    const self = await bound.shopCustomers
      .aggregate()
      .lookup({
        from: "shopCustomers",
        localField: "id",
        foreignField: "managerId",
        as: "reports",
      })
      .toArray()
    expect(self).toHaveLength(3)
    expect(self.every(({ reports }) => Array.isArray(reports))).toBe(true)
    await secondDatabase.collection("lookup_orders").insertOne({
      _id: new api.ObjectId(),
      customer_id: "one",
    })
    await secondDatabase.collection("lookup_customers").insertOne({
      _id: new api.ObjectId(),
      customer_code: "one",
      manager_id: customerIds[0],
      display_name: "Other database",
    })
    const secondBinding = api.mongoshape(secondDatabase, {
      schema: { shopOrders: orders, shopCustomers: customers },
    })
    expect(
      (
        await secondBinding.shopOrders
          .aggregate()
          .lookup({
            from: "shopCustomers",
            localField: "customerId",
            foreignField: "code",
            as: "matches",
          })
          .toArray()
      )[0]!.matches.map(({ name }) => name),
    ).toStrictEqual(["Other database"])
    expect(() =>
      // @ts-expect-error invalid lookup specification
      bound.shopOrders.aggregate().lookup({
        from: "shopCustomers",
        localField: "customer_id",
        foreignField: "code",
        as: "matches",
      }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid lookup specification
      bound.shopOrders.aggregate().lookup({
        from: "lookup_customers",
        localField: "customerId",
        foreignField: "code",
        as: "matches",
      }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid lookup specification
      bound.shopOrders.aggregate().lookup({
        from: "shopCustomers",
        localField: "customerId",
        foreignField: "customer_code",
        as: "matches",
      }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid lookup specification
      bound.shopOrders.aggregate().lookup({
        from: "shopCustomers",
        localField: "customerId",
        foreignField: "code",
        as: "matches",
        extra: true,
      }),
    ).toThrow(api.MongoShapeValidationError)
    const symbolOption = {
      from: "shopCustomers",
      localField: "customerId",
      foreignField: "code",
      as: "matches",
    }
    Object.defineProperty(symbolOption, Symbol("extra"), { value: true })
    // @ts-expect-error invalid lookup specification
    expect(() => bound.shopOrders.aggregate().lookup(symbolOption)).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() =>
      // @ts-expect-error invalid lookup specification
      bound.shopOrders.aggregate().lookup({
        from: "shopCustomers",
        localField: "customerId",
        foreignField: "code",
        as: "customer_id",
      }),
    ).toThrow(api.MongoShapeValidationError)
  } finally {
    aggregateSpy.mockRestore()
    await session.endSession()
    await database.collection("lookup_orders").deleteMany({})
    await database.collection("lookup_customers").deleteMany({})
    await secondDatabase.dropDatabase()
  }
})

it("joins reshaped rows, filters match elements and validates retained matches", async () => {
  const orders = api.collection("reshaped_lookup_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    quantity: api.number(),
  })
  const customers = api.collection("reshaped_lookup_customers", {
    id: api.objectId("_id"),
    code: api.string("customer_code"),
    displayName: api.string("display_name"),
  })
  const bound = api.mongoshape(database, { schema: { orders, customers } })
  const nativeOrders = database.collection("reshaped_lookup_orders")
  const nativeCustomers = database.collection("reshaped_lookup_customers")
  const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()] as const
  try {
    await nativeOrders.insertMany([
      { _id: ids[0], customer_id: "none", quantity: 3 },
      { _id: ids[1], customer_id: "one", quantity: 5 },
      { _id: ids[2], customer_id: "many", quantity: 7 },
    ])
    await nativeCustomers.insertMany([
      { _id: new api.ObjectId(), customer_code: "one", display_name: "Ada" },
      { _id: new api.ObjectId(), customer_code: "many", display_name: "Lin" },
      { _id: new api.ObjectId(), customer_code: "many", display_name: "Grace" },
    ])
    const projected = bound.orders
      .aggregate()
      .project({ buyer: "$customerId", quantity: 1 })
      .lookup({ from: "customers", localField: "buyer", foreignField: "code", as: "matches" })
    const filtered = await projected
      .match({ matches: { $elemMatch: { displayName: "Ada" } } })
      .toArray()
    expect(filtered).toHaveLength(1)
    expect(filtered[0]).toMatchObject({
      buyer: "one",
      quantity: 5,
      matches: [{ displayName: "Ada" }],
    })
    const unwound = await projected.unwind("$matches").toArray()
    expect(unwound.map(({ buyer, matches }) => [buyer, matches.displayName])).toStrictEqual([
      ["one", "Ada"],
      ["many", "Lin"],
      ["many", "Grace"],
    ])
    const preserved = await projected
      .unwind("$matches", { preserveNullAndEmptyArrays: true })
      .toArray()
    expect(preserved).toHaveLength(4)
    expect(preserved.find(({ buyer }) => buyer === "none")).toMatchObject({ buyer: "none" })
    expect(
      Object.hasOwn(
        preserved.find(({ buyer }) => buyer === "none")!,
        "matches",
      ),
    ).toBe(false)

    const grouped = bound.orders
      .aggregate()
      .group({ _id: "$customerId", quantity: { $sum: "$quantity" } })
      .lookup({ from: "customers", localField: "_id", foreignField: "code", as: "matches" })
    const nativeGrouped = await nativeOrders
      .aggregate([
        { $group: { _id: "$customer_id", quantity: { $sum: "$quantity" } } },
        { $sort: { _id: 1 } },
        {
          $lookup: {
            from: "reshaped_lookup_customers",
            localField: "_id",
            foreignField: "customer_code",
            as: "matches",
          },
        },
      ])
      .toArray()
    expect(await grouped.sort({ _id: 1 }).toArray()).toStrictEqual(
      nativeGrouped.map(({ _id, quantity, matches }) => ({
        _id,
        quantity,
        matches: (matches as Document[]).map(
          ({ _id: id, customer_code: code, display_name: displayName }) => ({
            id,
            code,
            displayName,
          }),
        ),
      })),
    )

    await nativeCustomers.insertOne({
      _id: new api.ObjectId(),
      customer_code: "broken",
      display_name: 17,
    })
    await nativeCustomers.insertOne({ _id: new api.ObjectId(), customer_code: "missing" })
    await nativeOrders.insertOne({ _id: new api.ObjectId(), customer_id: "broken", quantity: 1 })
    await nativeOrders.insertOne({ _id: new api.ObjectId(), customer_id: "missing", quantity: 1 })
    const malformed = bound.orders.aggregate().lookup({
      from: "customers",
      localField: "customerId",
      foreignField: "code",
      as: "matches",
    })
    const malformedNative = await nativeOrders
      .aggregate([
        {
          $lookup: {
            from: "reshaped_lookup_customers",
            localField: "customer_id",
            foreignField: "customer_code",
            as: "matches",
          },
        },
      ])
      .toArray()
    expect(
      malformedNative.some(({ matches }) =>
        (matches as Document[]).some(({ display_name }) => display_name === 17),
      ),
    ).toBe(true)
    expect(
      malformedNative.some(({ matches }) =>
        (matches as Document[]).some(
          (customer: Document) =>
            customer.customer_code === "missing" && !("display_name" in customer),
        ),
      ),
    ).toBe(true)
    const firstError = await malformed.toArray().catch((error) => error)
    expect(firstError).toMatchObject({
      operation: "aggregate",
      phase: "result",
      path: "matches.0.displayName",
      storedPath: "matches.0.display_name",
      rowIndex: 3,
      reason: "typeMismatch",
      expected: "string",
      actual: "number",
    })
    const secondError = await malformed.toArray().catch((error) => error)
    expect(secondError).toMatchObject({ path: "matches.0.displayName", rowIndex: 3 })
    await expect(
      (async () => {
        for await (const _row of malformed) void _row
      })(),
    ).rejects.toMatchObject({ path: "matches.0.displayName", rowIndex: 3 })
    const missingKeyError = await bound.orders
      .aggregate()
      .match({ customerId: "missing" })
      .lookup({
        from: "customers",
        localField: "customerId",
        foreignField: "code",
        as: "matches",
      })
      .toArray()
      .catch((error) => error)
    expect(missingKeyError).toMatchObject({
      path: "matches.0.displayName",
      storedPath: "matches.0.display_name",
      rowIndex: 0,
      reason: "missingField",
    })
    await expect(
      bound.orders
        .aggregate()
        .lookup({
          from: "customers",
          localField: "customerId",
          foreignField: "code",
          as: "matches",
        })
        .project({ id: 1, customerId: 1, quantity: 1 })
        .toArray(),
    ).resolves.toHaveLength(5)
  } finally {
    await nativeOrders.deleteMany({})
    await nativeCustomers.deleteMany({})
  }
})
