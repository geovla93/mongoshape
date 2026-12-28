import type { CommandStartedEvent, Document } from "mongodb"
import { it, expect } from "vitest"
import { api } from "../../helpers/installed.ts"
import { useDatabase } from "../../helpers/database.ts"

const { client: shopClient, first: database } = useDatabase()

it("composes lookup and unwind inside a facet without multiplying the summary", async () => {
  const orders = database.collection("facet_join_orders")
  const customers = database.collection("facet_join_customers")
  const ids = {
    first: new api.ObjectId(),
    second: new api.ObjectId(),
    third: new api.ObjectId(),
    c1a: new api.ObjectId(),
    c1b: new api.ObjectId(),
    malformed: new api.ObjectId(),
  }
  await orders.insertMany([
    { _id: ids.first, customer_id: "c1", status: "paid", amount: 65 },
    { _id: ids.second, customer_id: "c1", status: "paid", amount: 45 },
    { _id: ids.third, customer_id: "c2", status: "paid", amount: 65 },
    { _id: new api.ObjectId(), customer_id: "c2", status: "open", amount: 45 },
  ])
  await customers.insertMany([
    {
      _id: ids.c1a,
      customer_code: "c1",
      display_name: "A customer",
      profile_doc: { full_label: "A profile" },
    },
    {
      _id: ids.c1b,
      customer_code: "c1",
      display_name: "B customer",
      profile_doc: { full_label: "B profile" },
    },
    {
      _id: ids.malformed,
      customer_code: "bad",
      display_name: "Malformed customer",
      profile_doc: { full_label: 17 },
    },
  ])
  const customerDefinition = api.collection("facet_join_customers", {
    id: api.objectId("_id"),
    code: api.string("customer_code"),
    displayName: api.string("display_name"),
    profile: api.object("profile_doc", { label: api.string("full_label") }).optional(),
  })
  const orderDefinition = api.collection("facet_join_orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.oneOf(["open", "paid"]),
    amount: api.number(),
  })
  const bound = api.mongoshape(database, {
    schema: { orders: orderDefinition, customers: customerDefinition },
  }).orders
  const session = shopClient.startSession()
  const aggregateStarts: CommandStartedEvent[] = []
  const onCommand = (event: CommandStartedEvent) => {
    if (event.commandName === "aggregate" && event.command.aggregate === "facet_join_orders")
      aggregateStarts.push(event)
  }
  shopClient.on("commandStarted", onCommand)
  const prefix = [
    { $match: { status: "paid" } },
    { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
  ]
  const summary = {
    $group: { _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } },
  }
  type Mode = "default" | "join" | "preserve"
  const makeReport = (unwindMode: Mode) =>
    bound
      .aggregate({ session })
      .match({ status: "paid" })
      .group({
        _id: "$customerId",
        total: { $sum: "$amount" },
      })
      .facet({
        leaders: (branch) => {
          const joined = branch
            .sort({ total: -1, _id: 1 })
            .lookup({ from: "customers", localField: "_id", foreignField: "code", as: "matches" })
          if (unwindMode === "default") return joined.unwind("$matches")
          if (unwindMode === "preserve")
            return joined.unwind("$matches", { preserveNullAndEmptyArrays: true })
          return joined
        },
        summary: (branch) =>
          branch.group({
            _id: null,
            customers: { $count: {} },
            revenue: { $sum: "$total" },
          }),
      })
  const nativeReport = async (unwindMode: Mode, leaderLimit?: number) => {
    const details: Document[] = [{ $sort: { total: -1, _id: 1 } }]
    if (leaderLimit !== undefined) details.push({ $limit: leaderLimit })
    details.push({
      $lookup: {
        from: "facet_join_customers",
        localField: "_id",
        foreignField: "customer_code",
        as: "matches",
      },
    })
    if (unwindMode === "default") details.push({ $unwind: "$matches" })
    if (unwindMode === "preserve")
      details.push({ $unwind: { path: "$matches", preserveNullAndEmptyArrays: true } })
    const rows = await orders
      .aggregate([...prefix, { $facet: { leaders: details, summary: [summary] } }])
      .toArray()
    return rows.map(({ leaders, ...rest }) => ({
      ...rest,
      leaders: (leaders as Document[]).map(({ matches, ...row }) => ({
        ...row,
        ...(matches
          ? {
              matches:
                unwindMode === "join"
                  ? (matches as Document[]).map(
                      ({ _id, customer_code, display_name, profile_doc }) => ({
                        id: _id,
                        code: customer_code,
                        displayName: display_name,
                        profile: { label: profile_doc.full_label },
                      }),
                    )
                  : (() => {
                      const customer = Array.isArray(matches) ? matches[0] : matches
                      return {
                        id: customer._id,
                        code: customer.customer_code,
                        displayName: customer.display_name,
                        profile: { label: customer.profile_doc.full_label },
                      }
                    })(),
            }
          : {}),
      })),
    }))
  }
  try {
    for (const [mode, expectedLeaderCount] of [
      ["join", 2],
      ["default", 2],
      ["preserve", 3],
    ] as const) {
      const report = makeReport(mode)
      const result = await report.toArray()
      const appLeaders = result[0]!.leaders
      expect(appLeaders).toHaveLength(expectedLeaderCount)
      expect(result[0]!.summary).toStrictEqual([{ _id: null, customers: 2, revenue: 175 }])
      expect(appLeaders.filter((row) => row._id === "c1")).toHaveLength(mode === "join" ? 1 : 2)
      if (mode === "join") {
        expect(appLeaders.find((row) => row._id === "c1")!.matches).toHaveLength(2)
        expect(appLeaders.find((row) => row._id === "c2")!.matches).toStrictEqual([])
      } else {
        const c1Rows = appLeaders
          .filter((row) => row._id === "c1")
          .map((row) => {
            if (!row.matches || Array.isArray(row.matches))
              throw new Error("Expected an unwound match")
            return { ...row, matches: row.matches }
          })
        expect(c1Rows.map((row) => row.total)).toStrictEqual([110, 110])
        expect(c1Rows.map((row) => row.matches.id).sort()).toStrictEqual([ids.c1a, ids.c1b].sort())
        expect(c1Rows.map((row) => row.matches.profile!.label).sort()).toStrictEqual([
          "A profile",
          "B profile",
        ])
        if (mode === "preserve")
          expect(appLeaders.find((row) => row._id === "c2")).toStrictEqual({
            _id: "c2",
            total: 65,
          })
      }
      const command = aggregateStarts.at(-1)!.command
      expect(command.pipeline).toStrictEqual([
        ...prefix,
        {
          $facet: {
            leaders: [
              {
                $sort: new Map([
                  ["total", -1],
                  ["_id", 1],
                ]),
              },
              {
                $lookup: {
                  from: "facet_join_customers",
                  localField: "_id",
                  foreignField: "customer_code",
                  as: "matches",
                },
              },
              ...(mode === "default"
                ? [{ $unwind: "$matches" }]
                : mode === "preserve"
                  ? [{ $unwind: { path: "$matches", preserveNullAndEmptyArrays: true } }]
                  : []),
            ],
            summary: [summary],
          },
        },
      ])
      expect(command.lsid).toStrictEqual(session.id)
      expect(await nativeReport(mode)).toStrictEqual(result)
    }
    const limited = await bound
      .aggregate({ session })
      .match({ status: "paid" })
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .facet({
        leaders: (branch) =>
          branch
            .sort({ total: -1, _id: 1 })
            .limit(1)
            .lookup({ from: "customers", localField: "_id", foreignField: "code", as: "matches" })
            .unwind("$matches", { preserveNullAndEmptyArrays: true }),
        summary: (branch) =>
          branch.group({ _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } }),
      })
      .toArray()
    expect(limited[0]!.leaders).toHaveLength(2)
    expect(limited[0]!.summary).toStrictEqual([{ _id: null, customers: 2, revenue: 175 }])
    expect(limited).toStrictEqual(await nativeReport("preserve", 1))
    const empty = await bound
      .aggregate({ session })
      .match({ status: "paid", amount: { $gt: 500 } })
      .facet({
        leaders: (branch) =>
          branch
            .lookup({
              from: "customers",
              localField: "customerId",
              foreignField: "code",
              as: "matches",
            })
            .unwind("$matches", { preserveNullAndEmptyArrays: true }),
        summary: (branch) => branch.group({ _id: null, customers: { $count: {} } }),
      })
      .toArray()
    expect(empty).toStrictEqual([{ leaders: [], summary: [] }])
    const nativeEmpty = await orders
      .aggregate([
        { $match: { status: "paid", amount: { $gt: 500 } } },
        {
          $facet: {
            leaders: [
              {
                $lookup: {
                  from: "facet_join_customers",
                  localField: "customer_id",
                  foreignField: "customer_code",
                  as: "matches",
                },
              },
              { $unwind: { path: "$matches", preserveNullAndEmptyArrays: true } },
            ],
            summary: [{ $group: { _id: null, customers: { $count: {} } } }],
          },
        },
      ])
      .toArray()
    expect(empty).toStrictEqual(nativeEmpty)
    for (const withUnwind of [false, true])
      expect(() =>
        bound
          .aggregate()
          .group({ _id: "$customerId", total: { $sum: "$amount" } })
          .facet({
            leaders: (branch) => {
              const joined = branch.lookup({
                from: "customers",
                localField: "_id",
                foreignField: "code",
                as: "matches",
              })
              const staged = withUnwind ? joined.unwind("$matches") : joined
              // @ts-expect-error foreign collection outside this binding
              return staged.lookup({
                from: "outsideBinding",
                localField: "_id",
                foreignField: "code",
                as: "otherMatches",
              })
            },
          }),
      ).toThrow(api.MongoShapeValidationError)
    await customers.insertOne({
      _id: new api.ObjectId(),
      customer_code: "c1",
      display_name: "Bad customer",
      profile_doc: { full_label: 17 },
    })
    await expect(
      bound
        .aggregate()
        .match({ status: "paid" })
        .group({ _id: "$customerId", total: { $sum: "$amount" } })
        .facet({
          leaders: (branch) =>
            branch
              .match({ _id: "c1" })
              .lookup({
                from: "customers",
                localField: "_id",
                foreignField: "code",
                as: "matches",
              })
              .unwind("$matches"),
        })
        .toArray(),
    ).rejects.toMatchObject({
      operation: "aggregate",
      phase: "result",
      path: "leaders.2.matches.profile.label",
      storedPath: "leaders.2.matches.profile_doc.full_label",
      rowIndex: 0,
    })
  } finally {
    shopClient.off("commandStarted", onCommand)
    await session.endSession()
    await orders.drop().catch(() => {})
    await customers.drop().catch(() => {})
  }
})
