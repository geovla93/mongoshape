import { cursorFor } from "../../helpers/driver.ts"
import { it, expect, vi } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase } from "../../helpers/database.ts"

const { first } = useDatabase()

it("computes typed minimum and maximum values like native aggregation", async () => {
  const definition = api.collection("group_extrema_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.string(),
    amount: api.number("total_amount"),
    decimalAmount: api.decimal128("decimal_amount"),
    placedAt: api.date("placed_at"),
    optionalAmount: api.number("optional_amount").optional(),
    nullableAmount: api.number("nullable_amount").nullable(),
    details: api.object({ amount: api.number() }).nullable().optional(),
  })
  const native = first.collection("group_extrema_orders")
  const firstPaidDate = new Date("2026-01-02T00:00:00.000Z")
  const laterPaidDate = new Date("2026-01-03T00:00:00.000Z")
  await native.insertMany([
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      status: "paid",
      total_amount: 65,
      decimal_amount: api.Decimal128.fromString("65.00"),
      placed_at: firstPaidDate,
      nullable_amount: null,
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      status: "paid",
      total_amount: 45,
      decimal_amount: api.Decimal128.fromString("45.00"),
      placed_at: laterPaidDate,
      optional_amount: 45,
      nullable_amount: 45,
      details: { amount: 45 },
    },
    {
      _id: new api.ObjectId(),
      customer_id: "c1",
      status: "open",
      total_amount: 90,
      decimal_amount: api.Decimal128.fromString("90.00"),
      placed_at: new Date("2026-01-04T00:00:00.000Z"),
      nullable_amount: null,
      details: null,
    },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  try {
    const query = bound
      .aggregate()
      .match({ status: "paid" })
      .group({
        _id: "$customerId",
        low: { $min: "$amount" },
        high: { $max: "$amount" },
        latest: { $max: "$placedAt" },
        lowDecimal: { $min: "$decimalAmount" },
        optional: { $min: "$optionalAmount" },
        nullable: { $max: "$nullableAmount" },
        nested: { $max: "$details.amount" },
      })
    const rows = await query.toArray()
    const nativeRows = await native
      .aggregate([
        { $match: { status: "paid" } },
        {
          $group: {
            _id: "$customer_id",
            low: { $min: "$total_amount" },
            high: { $max: "$total_amount" },
            latest: { $max: "$placed_at" },
            lowDecimal: { $min: "$decimal_amount" },
            optional: { $min: "$optional_amount" },
            nullable: { $max: "$nullable_amount" },
            nested: { $max: "$details.amount" },
          },
        },
      ])
      .toArray()
    expect(rows).toStrictEqual(nativeRows)
    expect(rows[0]).toMatchObject({
      _id: "c1",
      low: 45,
      high: 65,
      latest: laterPaidDate,
      lowDecimal: api.Decimal128.fromString("45.00"),
      optional: 45,
      nullable: 45,
      nested: 45,
    })
    expect(rows[0]!.latest).toBeInstanceOf(Date)
    expect(rows[0]!.lowDecimal).toBeInstanceOf(api.Decimal128)
    expect(await query.toArray()).toStrictEqual(rows)
    expect(
      await bound
        .aggregate()
        .match({ status: "paid" })
        .group({ _id: "$customerId", low: { $min: "$amount" } })
        .toArray(),
    ).toStrictEqual([{ _id: "c1", low: 45 }])
    expect(
      await bound
        .aggregate()
        .match({ status: "open" })
        .group({
          _id: "$customerId",
          optional: { $min: "$optionalAmount" },
          nested: { $max: "$details.amount" },
        })
        .toArray(),
    ).toStrictEqual([{ _id: "c1", optional: null, nested: null }])
    expect(
      await bound
        .aggregate()
        .match({ status: "missing" })
        .group({ _id: null, low: { $min: "$amount" } })
        .toArray(),
    ).toStrictEqual([])
    expect(
      await bound
        .aggregate()
        .match({ status: "paid" })
        .group({ _id: "$customerId", high: { $max: "$amount" } })
        .match({ high: { $gte: 45 } })
        .project({ _id: 0, range: "$high" })
        .group({ _id: null, high: { $max: "$range" } })
        .toArray(),
    ).toStrictEqual([{ _id: null, high: 65 }])
    expect(() =>
      // @ts-expect-error invalid accumulator operand or operator
      bound.aggregate().group({ _id: "$customerId", low: { $min: "$missing" } }),
    ).toThrow(api.MongoShapeValidationError)
    // @ts-expect-error invalid accumulator operand or operator
    expect(() => bound.aggregate().group({ _id: "$customerId", low: { $min: 42 } })).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() =>
      // @ts-expect-error invalid accumulator operand or operator
      bound.aggregate().group({ _id: "$customerId", low: { $min: "$amount", extra: true } }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid accumulator operand or operator
      bound.aggregate().group({ _id: "$customerId", low: { $min: "$amount", $max: "$amount" } }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid accumulator operand or operator
      bound.aggregate().group({ _id: "$customerId", low: { $min: "$status" } }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid accumulator operand or operator
      bound.aggregate().group({ _id: "$customerId", low: { $max: "$details" } }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid accumulator operand or operator
      bound.aggregate().group({ _id: "$customerId", low: { $maximum: "$amount" } }),
    ).toThrow(expect.objectContaining({ expected: "$min, $max, $avg, $sum or $count" }))
    const aggregateBoundary = vi.spyOn(api.Collection.prototype, "aggregate")
    try {
      aggregateBoundary.mockImplementationOnce(() => cursorFor({ _id: "c1", low: "45" }))
      await expect(
        bound
          .aggregate()
          .group({ _id: "$customerId", low: { $min: "$amount" } })
          .toArray(),
      ).rejects.toMatchObject({
        phase: "result",
        path: "low",
        rowIndex: 0,
        expected: "number",
        actual: "string",
      })
      aggregateBoundary.mockImplementationOnce(() => cursorFor({ _id: "c1", low: null }))
      await expect(
        bound
          .aggregate()
          .group({ _id: "$customerId", low: { $max: "$amount" } })
          .toArray(),
      ).rejects.toMatchObject({
        phase: "result",
        path: "low",
        rowIndex: 0,
        expected: "number",
        actual: "null",
      })
      aggregateBoundary.mockImplementationOnce(() =>
        cursorFor({ high: 65, low: "ignored after projection" }),
      )
      await expect(
        bound
          .aggregate()
          .group({ _id: null, low: { $min: "$amount" }, high: { $max: "$amount" } })
          .project({ _id: 0, high: 1 })
          .toArray(),
      ).resolves.toStrictEqual([{ high: 65 }])
    } finally {
      aggregateBoundary.mockRestore()
    }
  } finally {
    await native.drop()
  }
})

it("computes numeric averages without changing counts and validates their result kinds", async () => {
  const definition = api.collection("group_average_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number("total_amount"),
    decimalAmount: api.decimal128("decimal_amount"),
    optionalDecimal: api.decimal128("optional_decimal").optional(),
    nullableAmount: api.number("nullable_amount").nullable(),
    details: api.object({ amount: api.number() }).nullable().optional(),
    placedAt: api.date("placed_at"),
  })
  const native = first.collection("group_average_orders")
  await native.insertMany([
    {
      _id: new api.ObjectId(),
      customer_id: "paid",
      total_amount: 65,
      decimal_amount: api.Decimal128.fromString("1.25"),
      nullable_amount: null,
      placed_at: new Date("2026-01-02T00:00:00.000Z"),
    },
    {
      _id: new api.ObjectId(),
      customer_id: "paid",
      total_amount: "45",
      decimal_amount: api.Decimal128.fromString("2.75"),
      optional_decimal: api.Decimal128.fromString("5.00"),
      nullable_amount: null,
      details: null,
      placed_at: new Date("2026-01-03T00:00:00.000Z"),
    },
    {
      _id: new api.ObjectId(),
      customer_id: "empty-values",
      total_amount: null,
      decimal_amount: null,
      nullable_amount: null,
      placed_at: new Date("2026-01-04T00:00:00.000Z"),
    },
    {
      _id: new api.ObjectId(),
      customer_id: "string-only",
      total_amount: "not numeric",
      decimal_amount: null,
      nullable_amount: null,
      placed_at: new Date("2026-01-05T00:00:00.000Z"),
    },
  ])
  const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
  try {
    const paidQuery = bound
      .aggregate()
      .match({ customerId: "paid" })
      .group({
        _id: "$customerId",
        mean: { $avg: "$amount" },
        decimalMean: { $avg: "$decimalAmount" },
        optionalMean: { $avg: "$optionalDecimal" },
        rows: { $count: {} },
      })
    const rows = await paidQuery.toArray()
    const nativeRows = await native
      .aggregate([
        { $match: { customer_id: "paid" } },
        {
          $group: {
            _id: "$customer_id",
            mean: { $avg: "$total_amount" },
            decimalMean: { $avg: "$decimal_amount" },
            optionalMean: { $avg: "$optional_decimal" },
            rows: { $count: {} },
          },
        },
      ])
      .toArray()
    expect(rows).toStrictEqual(nativeRows)
    expect(rows.find((row) => row._id === "paid")).toMatchObject({
      mean: 65,
      rows: 2,
    })
    expect(rows).toHaveLength(1)
    expect(rows.find((row) => row._id === "paid")!.decimalMean.toString()).toBe("2.00")
    expect(rows.find((row) => row._id === "paid")!.optionalMean!.toString()).toBe("5.00")
    expect(rows.find((row) => row._id === "paid")!.decimalMean).toBeInstanceOf(api.Decimal128)
    expect(await paidQuery.toArray()).toStrictEqual(rows)
    expect(
      await bound
        .aggregate()
        .match({ customerId: "empty-values" })
        .group({
          _id: "$customerId",
          nullableMean: { $avg: "$nullableAmount" },
          optionalMean: { $avg: "$optionalDecimal" },
          rows: { $count: {} },
        })
        .toArray(),
    ).toStrictEqual([{ _id: "empty-values", nullableMean: null, optionalMean: null, rows: 1 }])
    await expect(
      bound
        .aggregate()
        .match({ customerId: "string-only" })
        .group({ _id: "$customerId", mean: { $avg: "$amount" } })
        .toArray(),
    ).rejects.toMatchObject({
      phase: "result",
      path: "mean",
      rowIndex: 0,
      expected: "number",
      actual: "null",
    })
    expect(
      await bound
        .aggregate()
        .group({ _id: "$customerId", mean: { $avg: "$amount" } })
        .match({ mean: { $gte: 60 } })
        .group({ _id: null, mean: { $avg: "$mean" }, rows: { $count: {} } })
        .toArray(),
    ).toStrictEqual([{ _id: null, mean: 65, rows: 1 }])
    expect(
      await bound
        .aggregate()
        .match({ customerId: "absent" })
        .group({ _id: null, mean: { $avg: "$amount" } })
        .toArray(),
    ).toStrictEqual([])
    // @ts-expect-error invalid accumulator operand or operator
    expect(() => bound.aggregate().group({ _id: null, mean: { $avg: "$placedAt" } })).toThrow(
      api.MongoShapeValidationError,
    )
    for (const accumulator of [
      { $avg: "$amount", extra: true },
      { $avg: "$amount", $sum: "$amount" },
      { $average: "$amount" },
    ])
      // @ts-expect-error invalid accumulator operand or operator
      expect(() => bound.aggregate().group({ _id: null, mean: accumulator })).toThrow(
        api.MongoShapeValidationError,
      )

    const aggregateBoundary = vi.spyOn(api.Collection.prototype, "aggregate")
    try {
      aggregateBoundary.mockImplementationOnce(() => cursorFor({ _id: "paid", mean: null }))
      await expect(
        bound
          .aggregate()
          .group({ _id: "$customerId", mean: { $avg: "$amount" } })
          .toArray(),
      ).rejects.toMatchObject({
        phase: "result",
        path: "mean",
        rowIndex: 0,
        expected: "number",
        actual: "null",
      })
      aggregateBoundary.mockImplementationOnce(() => cursorFor({ _id: null, decimalMean: 0 }))
      await expect(
        bound
          .aggregate()
          .group({ _id: null, decimalMean: { $avg: "$decimalAmount" } })
          .toArray(),
      ).rejects.toMatchObject({
        phase: "result",
        path: "decimalMean",
        expected: "decimal128",
        actual: "number",
      })
      aggregateBoundary.mockImplementationOnce(() =>
        cursorFor({ _id: null, mean: api.Long.fromString("65") }),
      )
      await expect(
        bound
          .aggregate()
          .group({ _id: null, mean: { $avg: "$amount" } })
          .toArray(),
      ).rejects.toMatchObject({
        phase: "result",
        path: "mean",
        expected: "number",
        actual: "Long",
      })
    } finally {
      aggregateBoundary.mockRestore()
    }
  } finally {
    await native.drop()
  }
})

it("validates Decimal128 sums and rejects inexact BSON results", async () => {
  const decimalDefinition = api.collection("decimal_group_accumulators", {
    id: api.objectId("_id"),
    amount: api.decimal128(),
    optionalAmount: api.decimal128().optional(),
    maybeAmount: api.decimal128().nullable().optional(),
    details: api.object({ amount: api.decimal128() }).nullable().optional(),
  })
  const decimalNative = first.collection("decimal_group_accumulators")
  const oversized = first.collection("group_large_integer_sum")
  await decimalNative.insertOne({
    _id: new api.ObjectId(),
    amount: api.Decimal128.fromString("1.25"),
  })
  await oversized.insertOne({
    _id: new api.ObjectId(),
    amount: api.Long.fromString("9007199254740993"),
  })
  const decimalBound = api.mongoshape(first, { schema: { orders: decimalDefinition } }).orders
  const largeBound = api.mongoshape(first, {
    schema: {
      orders: api.collection("group_large_integer_sum", {
        id: api.objectId("_id"),
        amount: api.number(),
      }),
    },
  }).orders
  const aggregateBoundary = vi.spyOn(api.Collection.prototype, "aggregate")
  try {
    expect(
      await decimalBound
        .aggregate()
        .group({ _id: null, total: { $sum: "$amount" } })
        .toArray(),
    ).toStrictEqual([{ _id: null, total: api.Decimal128.fromString("1.25") }])
    expect(() =>
      // @ts-expect-error invalid accumulator operand or operator
      decimalBound.aggregate().group({ _id: null, total: { $sum: "$optionalAmount" } }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      // @ts-expect-error invalid accumulator operand or operator
      decimalBound.aggregate().group({ _id: null, total: { $sum: "$details.amount" } }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() =>
      decimalBound
        .aggregate()
        .group({ _id: "$maybeAmount" })
        // @ts-expect-error invalid accumulator operand or operator
        .group({ _id: "$_id", total: { $sum: "$_id" } }),
    ).toThrow(api.MongoShapeValidationError)
    await expect(
      largeBound
        .aggregate()
        .group({ _id: null, total: { $sum: "$amount" } })
        .toArray(),
    ).rejects.toMatchObject({
      operation: "aggregate",
      phase: "result",
      path: "total",
      actual: "Long",
    })
    aggregateBoundary.mockImplementationOnce(() =>
      cursorFor({ _id: null, rows: api.Long.fromString("9007199254740993") }),
    )
    await expect(
      decimalBound
        .aggregate()
        .group({ _id: null, rows: { $count: {} } })
        .toArray(),
    ).rejects.toMatchObject({ path: "rows", expected: "number", actual: "Long" })
    aggregateBoundary.mockImplementationOnce(() => cursorFor({ _id: null, total: 0 }))
    await expect(
      decimalBound
        .aggregate()
        .group({ _id: null, total: { $sum: "$amount" } })
        .toArray(),
    ).rejects.toMatchObject({ path: "total", expected: "decimal128", actual: "number" })
  } finally {
    aggregateBoundary.mockRestore()
    await decimalNative.drop().catch(() => undefined)
    await oversized.drop().catch(() => undefined)
  }
})
