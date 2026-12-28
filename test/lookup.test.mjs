import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  dropExistingShop,
  installConsumer,
  installExistingShop,
  packConsumer,
} from "./installed-app.mjs"
import { verifyEditor } from "./release-editor.mjs"

let directory, app, api, orders, tarballPath, shopDirectory, shopDatabaseName, shopApp

const createCompletionProbe = (ts, sources, options, currentDirectory) => {
  let source = Object.values(sources)[0]
  let version = 0
  const fileName = Object.keys(sources)[0]
  const host = {
    getCompilationSettings: () => options,
    getScriptFileNames: () => [fileName],
    getScriptVersion: () => String(version),
    getScriptSnapshot: (name) =>
      name === fileName
        ? ts.ScriptSnapshot.fromString(source)
        : ts.sys.fileExists(name)
          ? ts.ScriptSnapshot.fromString(ts.sys.readFile(name))
          : undefined,
    getCurrentDirectory: () => currentDirectory,
    getDefaultLibFileName: (config) => ts.getDefaultLibFilePath(config),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
  }
  const service = ts.createLanguageService(host)
  return {
    entriesAt(fileName, position) {
      return (
        service
          .getCompletionsAtPosition(fileName, position, {})
          ?.entries.map((entry) => entry.name) ?? []
      )
    },
    setSource(nextSource) {
      source = nextSource
      version += 1
      service.cleanupSemanticCache()
    },
  }
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "mongoshape-consumer-"))
  tarballPath = await packConsumer(directory)
  app = await installConsumer(directory, tarballPath)
  shopDirectory = await mkdtemp(join(tmpdir(), "mongoshape-existing-shop-"))
  shopDatabaseName = `mongoshape_existing_shop_${new app.api.ObjectId().toHexString()}`
  shopApp = await installExistingShop(shopDirectory, shopDatabaseName, tarballPath)
  shopApp.runLookup()
  api = shopApp.api
  orders = api.collection("orders", {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    amount: api.number(),
  })
}, 120_000)

afterAll(async () => {
  try {
    if (shopDirectory && shopApp) await dropExistingShop(shopDirectory, shopDatabaseName)
  } finally {
    if (shopDirectory) await rm(shopDirectory, { recursive: true, force: true })
    if (directory) await rm(directory, { recursive: true, force: true })
  }
})

it("offers application field names in scalar filter completions", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "completion-probe.ts")
  const source = [
    'import { collection, objectId, string, number, oneOf, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), customerId: string("customer_id"), amount: number(), status: oneOf(["open", "paid"]) })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    "bound.find({  })",
  ].join("\n")
  const options = ts.getParsedCommandLineOfConfigFile(
    join(shopApp.consumerDirectory, "tsconfig.json"),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
      },
    },
  ).options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const position = source.indexOf("  })") + 2
  const entries = probe.entriesAt(fileName, position)
  expect(entries).toEqual(expect.arrayContaining(["id", "customerId", "amount", "status"]))
  expect(entries).not.toContain("customer_id")
}, 120_000)

it("offers each aggregation row shape and diagnoses a discarded field at its use", async () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "aggregation-editor-probe.ts")
  const source = [
    'import { collection, object, objectId, string, number, oneOf, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), customerId: string("customer_id"), amount: number(), status: oneOf(["open", "paid"]), shipping: object("shipping_address", { postalCode: string("postal_code") }).optional() })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    'const totals = bound.aggregate().match({ status: "paid" }).group({ _id: "$customerId", total: { $sum: "$amount" } })',
    'const summary = totals.group({ _id: null, sum: { $sum: "$total" }, customers: { $count: {} } })',
    'const renamed = totals.project({ _id: 0, customerId: "$_id" })',
    'const leaderboard = totals.project({ _id: 0, customerId: "$_id", total: 1 })',
    'const named = bound.aggregate().group({ _id: { customer: "$customerId", state: "$status" }, total: { $sum: "$amount" } })',
    'named.match({ "_id.state": "paid" })',
    'named.match({ "_id.customer": "c1" })',
    'named.sort({ "_id.customer": 1 })',
    'const namedProjection = named.project({ _id: 0, customerId: "$_id.customer", total: 1 })',
    "namedProjection.match({  })",
    "totals.sort({  total: 1,  })",
    "renamed.sort({  customerId: 1,  })",
    "leaderboard.sort({  customerId: 1,  })",
    'const destination = bound.aggregate().project({ id: 0, destination: "$shipping" })',
    "const repeatedDestination = destination.project({ destination: 1 })",
    "bound.aggregate().match({  })",
    "totals.match({  })",
    "summary.match({  })",
    "renamed.match({  })",
    "repeatedDestination.match({  })",
    'totals.match({ status: "paid" })',
    'summary.match({ status: "paid" })',
    "renamed.match({ total: 1 })",
    'repeatedDestination.match({ "destination.postalCode": "10558" })',
    'repeatedDestination.match({ "destination.postalCodeTypo": "10558" })',
  ].join("\n")
  const sortCompletionSource = source.replace("totals.sort({  total: 1,  })", "totals.sort({  })")
  const renamedSortCompletionSource = source.replace(
    "renamed.sort({  customerId: 1,  })",
    "renamed.sort({  })",
  )
  const leaderboardSortCompletionSource = source.replace(
    "leaderboard.sort({  customerId: 1,  })",
    "leaderboard.sort({  })",
  )
  await writeFile(fileName, source)
  try {
    const config = ts.readConfigFile(
      join(shopApp.consumerDirectory, "tsconfig.json"),
      ts.sys.readFile,
    )
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, shopApp.consumerDirectory)
    const probe = createCompletionProbe(
      ts,
      { [fileName]: source },
      parsed.options,
      shopApp.consumerDirectory,
    )
    const position = source.indexOf("totals.match({  })") + "totals.match({  ".length
    const completions = probe.entriesAt(fileName, position)
    expect(completions).toEqual(expect.arrayContaining(["_id", "total"]))
    expect(completions).not.toContain("status")
    const summaryPosition = source.indexOf("summary.match({  })") + "summary.match({  ".length
    const summaryCompletions = probe.entriesAt(fileName, summaryPosition)
    expect(summaryCompletions).toEqual(expect.arrayContaining(["_id", "sum", "customers"]))
    expect(summaryCompletions).not.toContain("status")
    expect(summaryCompletions).not.toContain("total")
    const renamedPosition = source.indexOf("renamed.match({  })") + "renamed.match({  ".length
    const renamedCompletions = probe.entriesAt(fileName, renamedPosition)
    expect(renamedCompletions).toContain("customerId")
    expect(renamedCompletions).not.toContain("total")
    expect(renamedCompletions).not.toContain("status")
    const namedPosition =
      source.indexOf("namedProjection.match({  })") + "namedProjection.match({  ".length
    const namedCompletions = probe.entriesAt(fileName, namedPosition)
    expect(namedCompletions).toEqual(expect.arrayContaining(["customerId", "total"]))
    expect(namedCompletions).not.toContain("status")
    const namedPathPosition = source.indexOf('"_id.state": "paid"') + '"_id.'.length
    const namedPathCompletions = probe.entriesAt(fileName, namedPathPosition)
    expect(namedPathCompletions).toContain("_id.customer")
    expect(namedPathCompletions).not.toContain("_id.customer_id")
    const namedValuePosition = source.indexOf('"_id.state": "paid"') + '"_id.state": "'.length
    const namedValueCompletions = probe.entriesAt(fileName, namedValuePosition)
    expect(namedValueCompletions).toEqual(expect.arrayContaining(["open", "paid"]))
    const destinationPosition =
      source.indexOf("repeatedDestination.match({  })") + "repeatedDestination.match({  ".length
    const destinationCompletions = probe.entriesAt(fileName, destinationPosition)
    expect(destinationCompletions).toContain("destination")
    expect(destinationCompletions).not.toContain("shipping")
    expect(destinationCompletions).not.toContain("status")
    const sourcePosition =
      source.indexOf("bound.aggregate().match({  })") + "bound.aggregate().match({  ".length
    const sourceCompletions = probe.entriesAt(fileName, sourcePosition)
    expect(sourceCompletions).toEqual(
      expect.arrayContaining(["id", "customerId", "amount", "status"]),
    )
    probe.setSource(sortCompletionSource)
    const sortPosition =
      sortCompletionSource.indexOf("totals.sort({  })") + "totals.sort({  ".length
    const sortCompletions = probe.entriesAt(fileName, sortPosition)
    expect(sortCompletions).toEqual(expect.arrayContaining(["_id", "total"]))
    expect(sortCompletions).not.toContain("status")
    expect(sortCompletions).not.toContain("__invalidSort")
    expect(
      sortCompletions
        .filter((entry) => ["_id", "total", "customerId", "status"].includes(entry))
        .sort(),
    ).toStrictEqual(["_id", "total"])
    probe.setSource(leaderboardSortCompletionSource)
    const leaderboardSortPosition =
      leaderboardSortCompletionSource.indexOf("leaderboard.sort({  })") +
      "leaderboard.sort({  ".length
    const leaderboardSortCompletions = probe.entriesAt(fileName, leaderboardSortPosition)
    expect(leaderboardSortCompletions).not.toContain("__invalidSort")
    expect(
      leaderboardSortCompletions
        .filter((entry) => ["_id", "total", "customerId", "status"].includes(entry))
        .sort(),
    ).toStrictEqual(["customerId", "total"])
    probe.setSource(renamedSortCompletionSource)
    const renamedSortPosition =
      renamedSortCompletionSource.indexOf("renamed.sort({  })") + "renamed.sort({  ".length
    const renamedSortCompletions = probe.entriesAt(fileName, renamedSortPosition)
    expect(renamedSortCompletions).toContain("customerId")
    expect(renamedSortCompletions).not.toContain("_id")

    const program = ts.createProgram([fileName], parsed.options)
    const diagnostics = ts.getPreEmitDiagnostics(program)
    expect(diagnostics).toHaveLength(4)
    expect(diagnostics.map(({ start }) => start)).toEqual([
      source.indexOf('status: "paid"', source.indexOf("totals.match({ status")),
      source.indexOf('status: "paid"', source.indexOf("summary.match({ status")),
      source.indexOf("total: 1", source.indexOf("renamed.match({ total")),
      source.indexOf('"destination.postalCodeTypo":'),
    ])
  } finally {
    await rm(fileName, { force: true })
  }
}, 120_000)

it("diagnoses missing parent guards on saved and returned nested updates", async () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "guarded-update-diagnostic.ts")
  await writeFile(
    fileName,
    [
      'import { ObjectId } from "mongodb"',
      'import { collection, mongoshape, object, objectId, string } from "mongoshape"',
      'import type { Db } from "mongodb"',
      'const definition = collection("orders", { id: objectId("_id"), shipping: object({ postalCode: string(), details: object({ label: string() }).optional() }).nullable().optional() })',
      "declare const native: Db",
      "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
      'bound.updateOne({ id: new ObjectId() }, { $set: { "shipping.postalCode": "10558" } })',
      "const saved = { id: new ObjectId() } as const",
      'bound.updateOne(saved, { $set: { "shipping.postalCode": "11527" } })',
      "const returned = () => ({ $and: [{ id: new ObjectId() }, { $or: [{ shipping: { $hasValue: true } }, { id: new ObjectId() }] }] }) as const",
      'bound.updateMany(returned(), { $set: { "shipping.postalCode": "11527" } })',
      'bound.updateOne({ shipping: { $hasValue: true } }, { $set: { "shipping.details.label": "x" } })',
    ].join("\n"),
  )
  try {
    const configPath = join(shopApp.consumerDirectory, "tsconfig.json")
    const config = ts.readConfigFile(configPath, ts.sys.readFile)
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, shopApp.consumerDirectory)
    const program = ts.createProgram([fileName], parsed.options)
    const diagnostics = ts.getPreEmitDiagnostics(program).map((diagnostic) => ({
      line: diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line,
      message: ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
    }))
    expect(diagnostics).toHaveLength(4)
    expect(diagnostics.map(({ line }) => line)).toEqual([6, 8, 10, 11])
    for (const { message } of diagnostics.slice(0, 3)) {
      expect(message).toContain("Update path 'shipping.postalCode'")
      expect(message).toContain("condition on 'shipping'")
      expect(message).not.toContain("__mongoshape_nested_update_guard__")
      expect(message).not.toMatch(/Property .+ is missing/)
    }
    expect(diagnostics[3].message).toContain("Update path 'shipping.details.label'")
    expect(diagnostics[3].message).toContain("condition on 'shipping.details'")
  } finally {
    await rm(fileName, { force: true })
  }
}, 120_000)

it("declares the supported versions and shares the application's driver", () => {
  expect(shopApp.metadata.engines.node).toBe("^22.24.0 || ^24.0.0 || ^26.0.0")
  expect(shopApp.metadata.peerDependencies.mongodb).toBe("^7.6.0 || ^8.0.0")
  expect(shopApp.packageDriverPath).toBe(shopApp.appDriverPath)
})

describe("collection definitions", () => {
  it.each(["", "$bad", "bad.name", "bad\0name"])("rejects the name %j", (name) => {
    const { collection, objectId, string } = api
    expect(() => collection(name, { id: objectId("_id") })).toThrow()
    expect(() => collection("orders", { id: objectId("_id"), [name]: string() })).toThrow()
    expect(() => collection("orders", { id: objectId("_id"), label: string(name) })).toThrow()
  })

  it("requires exactly one root ObjectId stored as _id", () => {
    const { collection, objectId, string } = api
    expect(() => collection("orders", { customerId: string() })).toThrow()
    expect(() => collection("orders", { id: string("_id"), amount: api.number() })).toThrow()
    expect(() => collection("orders", { id: objectId("_id"), _id: objectId() })).toThrow()
    expect(() =>
      collection("orders", { id: objectId("_id").nullable(), value: string() }),
    ).toThrow()
    expect(() =>
      collection("orders", { id: objectId("_id").default(new api.ObjectId()), value: string() }),
    ).toThrow()
    expect(() =>
      collection("orders", { id: objectId("_id").optional(), value: string() }),
    ).toThrow()
  })

  it("rejects invalid fields and colliding stored names", () => {
    const { collection, objectId, string, number } = api
    const id = objectId("_id")
    expect(() => objectId(null)).toThrow()
    expect(() => collection("orders", { id, invalid: orders })).toThrow()
    expect(() => collection("orders", { id, invalid: { child: string() } })).toThrow()
    expect(() => collection("orders", { id, a: string("same"), b: number("same") })).toThrow()
    expect(() => collection("orders", { id, label: string("value"), value: number() })).toThrow()
    expect(() =>
      collection("orders", {
        id,
        nested: api.object({ postalCode: string("postal_code"), postal_code: string() }),
      }),
    ).toThrow()
    expect(() => api.object({ postalCode: string() }, { ignored: string() })).toThrow(TypeError)
    expect(() => api.object(new Date())).toThrow(TypeError)
  })

  it("snapshots embedded field maps at declaration without inspecting internals", () => {
    const fields = { postalCode: api.string("postal_code") }
    const address = api.object(fields)
    fields.extra = api.string("postal_code")
    const definition = api.collection("orders", { id: api.objectId("_id"), address })
    expect(() =>
      api.mongoshape({ collection: () => ({}) }, { schema: { shop: definition } }),
    ).not.toThrow()
  })

  it("captures root field mappings once", async () => {
    let reads = 0
    const fields = {
      id: api.objectId("_id"),
      a: api.string("first"),
      get b() {
        reads++
        return api.string(reads <= 2 ? "second" : "first")
      },
    }
    const definition = api.collection("orders", fields)
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const bound = api.mongoshape(
      { collection: () => ({ insertOne }) },
      { schema: { orders: definition } },
    ).orders
    const id = new api.ObjectId()

    const returnedId = await bound.insertOne({ id, a: "value-a", b: "value-b" })

    expect(insertOne.mock.calls[0][0]).toEqual({
      _id: id,
      first: "value-a",
      second: "value-b",
    })
    expect(returnedId).toEqual(id)
    expect(reads).toBe(1)
  })

  it("captures embedded field mappings once", async () => {
    let reads = 0
    const fields = {
      get postalCode() {
        reads++
        return api.string(reads === 1 ? "postal_code" : "changed")
      },
      country: api.string("country_code"),
    }
    const address = api.object(fields)
    const definition = api.collection("orders", { id: api.objectId("_id"), address })
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const bound = api.mongoshape(
      { collection: () => ({ insertOne }) },
      { schema: { orders: definition } },
    ).orders

    await bound.insertOne({
      id: new api.ObjectId(),
      address: { postalCode: "known", country: "GR" },
    })

    expect(insertOne.mock.calls[0][0].address).toEqual({
      postal_code: "known",
      country_code: "GR",
    })
    expect(reads).toBe(1)
  })

  it("rejects a collision in the first field map snapshot", () => {
    let reads = 0
    const fields = {
      id: api.objectId("_id"),
      a: api.string("same"),
      get b() {
        reads++
        return api.string(reads === 1 ? "same" : "unique")
      },
    }

    expect(() => api.collection("orders", fields)).toThrow(TypeError)
    expect(reads).toBe(1)
  })

  it("keeps the first root ID field mapping", async () => {
    let reads = 0
    const fields = {
      get id() {
        reads++
        return reads === 1 ? api.objectId("_id") : api.string("_id")
      },
      label: api.string(),
    }
    const definition = api.collection("orders", fields)
    const insertOne = vi.fn().mockResolvedValue({ acknowledged: true })
    const bound = api.mongoshape(
      { collection: () => ({ insertOne }) },
      { schema: { orders: definition } },
    ).orders
    const id = new api.ObjectId()

    const returnedId = await bound.insertOne({ id, label: "kept" })

    expect(insertOne.mock.calls[0][0]).toEqual({ _id: id, label: "kept" })
    expect(returnedId).toEqual(id)
    expect(reads).toBe(1)
  })

  it("rejects malformed oneOf choices and the removed choices-then-name call", () => {
    const sparseChoices = ["open"]
    sparseChoices.length = 2
    expect(() => api.oneOf(sparseChoices)).toThrow(TypeError)
    expect(() => api.oneOf(["open"], "status_text")).toThrow(TypeError)
    expect(() => api.oneOf("bad.name", ["open"])).toThrow(TypeError)
  })
})

async function validationError(promise) {
  await expect(promise).rejects.toBeInstanceOf(api.MongoShapeValidationError)
  return promise.catch((error) => error)
}

function observeFindCursors(sort) {
  const cursors = []
  const find = api.Collection.prototype.find
  const spy = vi.spyOn(api.Collection.prototype, "find").mockImplementation(function (...args) {
    const cursor = find.apply(this, args)
    if (sort) cursor.sort(sort)
    cursors.push({ cursor, close: vi.spyOn(cursor, "close") })
    return cursor
  })
  return { spy, cursors }
}

describe("installed application on a replica set", () => {
  let client, first, second, id, malformedId, missingFieldId, findOne
  const commands = []
  const bind = (db) => api.mongoshape(db, { schema: { shopOrders: orders } }).shopOrders

  beforeAll(async () => {
    const uri = process.env.MONGODB_URI
    if (!uri) throw new Error("Set MONGODB_URI to a test replica set")
    client = new api.MongoClient(uri, { monitorCommands: true })
    await client.connect()
    const hello = await client.db("admin").command({ hello: 1 })
    expect(hello.setName).toBeTruthy()
    client.on("commandStarted", (event) => commands.push(event))

    const database = () => client.db(`mongoshape_${new api.ObjectId().toHexString()}`)
    first = database()
    second = database()
    id = new api.ObjectId()
    malformedId = new api.ObjectId()
    missingFieldId = new api.ObjectId()
    await first.collection("orders").insertMany([
      { _id: id, customer_id: "c1", amount: 65, unmodeled: "keep me" },
      { _id: malformedId, customer_id: "c2", amount: "private-value" },
      { _id: missingFieldId, customerId: "stale-spelling", amount: 12 },
    ])
    await second.collection("orders").insertOne({ _id: id, customer_id: "other-db", amount: 90 })
  }, 30_000)

  afterAll(async () => {
    try {
      await Promise.all([first?.dropDatabase(), second?.dropDatabase()])
    } finally {
      await client?.close()
    }
  })

  beforeEach(() => {
    commands.length = 0
    findOne = vi.spyOn(api.Collection.prototype, "findOne")
  })

  afterEach(() => vi.restoreAllMocks())

  it("reads an alternate root ID alongside an application field named _id", async () => {
    const definition = api.collection("alternate_read_ids", {
      orderId: api.objectId("_id"),
      _id: api.string("legacy_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const native = first.collection("alternate_read_ids")
    const bound = api.mongoshape(first, { schema: { alternateOrders: definition } }).alternateOrders
    const ids = [new api.ObjectId(), new api.ObjectId()]
    await native.insertMany([
      { _id: ids[0], legacy_id: "old-1", status: "open" },
      { _id: ids[1], legacy_id: "old-2", status: "paid" },
    ])

    const projected = await bound.find({}, { projection: { _id: 1 }, sort: { _id: 1 } }).toArray()
    expect(projected).toStrictEqual([
      { orderId: ids[0], _id: "old-1" },
      { orderId: ids[1], _id: "old-2" },
    ])
    expect(await bound.findOne({ _id: "old-2" })).toStrictEqual({
      orderId: ids[1],
      _id: "old-2",
      status: "paid",
    })
    expect(await bound.countDocuments({ status: "open" })).toBe(1)
    expect((await bound.distinct("_id", {})).toSorted()).toStrictEqual(["old-1", "old-2"])
    const findCommand = commands.find(
      (event) => event.commandName === "find" && event.command.find === "alternate_read_ids",
    ).command
    expect(findCommand.projection).toStrictEqual({ legacy_id: 1 })
    expect([...findCommand.sort]).toStrictEqual([["legacy_id", 1]])
  })

  it("sorts projected reads by mapped fields without adding a tie breaker", async () => {
    const definition = api.collection("sorted_projected_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const native = first.collection("sorted_projected_orders")
    const ids = [
      new api.ObjectId("000000000000000000000002"),
      new api.ObjectId("000000000000000000000001"),
      new api.ObjectId("000000000000000000000000"),
    ]
    await native.insertMany([
      { _id: ids[0], customer_id: "first", amount: 45 },
      { _id: ids[1], customer_id: "second", amount: 45 },
      { _id: ids[2], customer_id: "lower", amount: 30 },
    ])

    const page = await bound
      .find({}, { projection: { id: 0, customerId: 1 }, sort: { amount: -1, id: 1 } })
      .toArray()
    expect(page).toHaveLength(3)
    expect(page.map((row) => row.customerId)).toEqual(["second", "first", "lower"])
    const findCommand = commands.find(
      (event) => event.commandName === "find" && event.command.find === "sorted_projected_orders",
    ).command
    expect([...findCommand.sort]).toEqual([
      ["amount", -1],
      ["_id", 1],
    ])
    expect(findCommand.projection).toStrictEqual({ _id: 0, customer_id: 1 })

    const firstSorted = await bound.findOne(
      {},
      { projection: { id: 0, customerId: 1 }, sort: { amount: 1 } },
    )
    expect(firstSorted).toStrictEqual({ customerId: "lower" })
    const findOneSort = commands
      .filter(
        (event) =>
          event.commandName === "find" &&
          event.command.find === "sorted_projected_orders" &&
          event.command.sort,
      )
      .at(-1).command.sort
    expect([...findOneSort]).toEqual([["amount", 1]])
  })

  it("counts full matches and returns validated distinct mapped scalar values", async () => {
    const definition = api.collection("count_distinct_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      shipping: api
        .object("shipping_address", {
          postalCode: api.string("postal_code"),
          nullablePostalCode: api.string("postal_code_nullable").nullable().optional(),
        })
        .nullable()
        .optional(),
    })
    const native = first.collection("count_distinct_orders")
    const bound = api.mongoshape(first, { schema: { shopOrders: definition } }).shopOrders
    await native.insertMany([
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        shipping_address: { postal_code: "10558", postal_code_nullable: "10558" },
      },
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        shipping_address: { postal_code: "10558", postal_code_nullable: null },
      },
      { _id: new api.ObjectId(), customer_id: "c2", shipping_address: {} },
      { _id: new api.ObjectId(), customer_id: "c2" },
      { _id: new api.ObjectId(), customer_id: "c3", shipping_address: null },
    ])

    const session = client.startSession()
    const countDocuments = vi.spyOn(api.Collection.prototype, "countDocuments")
    const distinct = vi.spyOn(api.Collection.prototype, "distinct")
    try {
      expect(await bound.countDocuments({ "shipping.postalCode": "10558" })).toBe(2)
      expect(await bound.countDocuments({ customerId: "none" })).toBe(0)
      expect(await bound.countDocuments({ customerId: "c1" }, { session })).toBe(
        await native.countDocuments({ customer_id: "c1" }),
      )
      expect((await bound.distinct("customerId", {}, { session })).toSorted()).toEqual([
        "c1",
        "c2",
        "c3",
      ])
      const typedPostalCodes = await bound.distinct("shipping.nullablePostalCode", {})
      const directPostalCodes = await native.distinct("shipping_address.postal_code_nullable", {})
      const sortPostalCodes = (values) =>
        values.toSorted((left, right) =>
          left === null ? -1 : right === null ? 1 : left.localeCompare(right),
        )
      expect(sortPostalCodes(typedPostalCodes)).toEqual(sortPostalCodes(directPostalCodes))
      expect(typedPostalCodes).toHaveLength(2)
      expect(await bound.distinct("shipping.postalCode", {})).toEqual(["10558"])
      expect(await bound.distinct("customerId", { customerId: "missing" })).toEqual([])
      const nestedDottedFilter = { "shipping.postalCode": "10558" }
      const nestedDottedCallIndex = distinct.mock.calls.length
      expect(await bound.distinct("customerId", nestedDottedFilter)).toEqual(["c1"])
      expect(
        await native.distinct("customer_id", { "shipping_address.postal_code": "10558" }),
      ).toEqual(["c1"])
      expect(distinct.mock.calls[nestedDottedCallIndex].slice(0, 2)).toStrictEqual([
        "customer_id",
        { "shipping_address.postal_code": "10558" },
      ])
      const nestedFilter = { shipping: { $ne: null } }
      const nestedFilterCallIndex = distinct.mock.calls.length
      expect(sortPostalCodes(await bound.distinct("shipping.postalCode", nestedFilter))).toEqual(
        sortPostalCodes(
          await native.distinct("shipping_address.postal_code", {
            shipping_address: { $ne: null },
          }),
        ),
      )
      expect(distinct.mock.calls[nestedFilterCallIndex].slice(0, 2)).toStrictEqual([
        "shipping_address.postal_code",
        { shipping_address: { $ne: null } },
      ])

      const sessionCountCall = countDocuments.mock.calls.find(
        ([filter]) => filter.customer_id === "c1",
      )
      expect(sessionCountCall[0]).toStrictEqual({ customer_id: "c1" })
      expect(distinct.mock.calls[0].slice(0, 2)).toStrictEqual(["customer_id", {}])
      expect(
        distinct.mock.calls.some(
          ([path, filter]) =>
            path === "shipping_address.postal_code_nullable" && Object.keys(filter).length === 0,
        ),
      ).toBe(true)
      expect(distinct.mock.calls[0][2].session).toBe(session)
      expect(sessionCountCall[1].session).toBe(session)
      const distinctCommand = commands.find(
        (event) =>
          event.commandName === "distinct" && event.command.distinct === "count_distinct_orders",
      ).command
      expect(distinctCommand.key).toBe("customer_id")
      expect(distinctCommand.query).toStrictEqual({})
      expect(distinctCommand.lsid).toStrictEqual(session.id)
    } finally {
      await session.endSession()
    }
  })

  it("rejects invalid count and distinct inputs before calling the driver", async () => {
    const definition = api.collection("invalid_count_distinct_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      shipping: api
        .object("shipping_address", { postalCode: api.string("postal_code") })
        .optional(),
      addresses: api.array(api.object({ postalCode: api.string("postal_code") })),
      tags: api.array(api.string()),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const countDocuments = vi.spyOn(api.Collection.prototype, "countDocuments")
    const distinct = vi.spyOn(api.Collection.prototype, "distinct")
    await expect(bound.countDocuments({ customerId: 42 })).rejects.toMatchObject({
      operation: "countDocuments",
      phase: "input",
      path: "customerId",
      storedPath: "customer_id",
      reason: "typeMismatch",
    })
    await expect(bound.distinct("shipping", {})).rejects.toMatchObject({
      operation: "distinct",
      phase: "input",
      path: "shipping",
      storedPath: "shipping_address",
      reason: "unsupportedDistinctPath",
    })
    await expect(bound.distinct("tags", {})).rejects.toMatchObject({
      operation: "distinct",
      phase: "input",
      reason: "unsupportedDistinctPath",
    })
    await expect(bound.distinct("addresses.postalCode", {})).rejects.toMatchObject({
      operation: "distinct",
      phase: "input",
      path: "addresses.postalCode",
      storedPath: "addresses",
      reason: "unsupportedDistinctPath",
    })
    await expect(
      bound.distinct("shipping.postalCode", { customer_id: "c1" }),
    ).rejects.toMatchObject({
      operation: "distinct",
      phase: "input",
      path: "customer_id",
      reason: "unknownField",
    })
    await expect(bound.countDocuments({}, { skip: 1 })).rejects.toMatchObject({
      operation: "countDocuments",
      phase: "input",
      path: "skip",
      reason: "unsupportedOption",
    })
    await expect(bound.distinct("customerId", {}, { limit: 1 })).rejects.toMatchObject({
      operation: "distinct",
      phase: "input",
      path: "limit",
      reason: "unsupportedOption",
    })
    expect(countDocuments).not.toHaveBeenCalled()
    expect(distinct).not.toHaveBeenCalled()
  })

  it("rejects a malformed distinct scalar as a whole with mapped validation details", async () => {
    const definition = api.collection("invalid_distinct_result_orders", {
      id: api.objectId("_id"),
      shipping: api.object("shipping_address", { postalCode: api.string("postal_code") }),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    await first.collection("invalid_distinct_result_orders").insertOne({
      _id: new api.ObjectId(),
      shipping_address: { postal_code: 10558 },
    })
    const error = await validationError(bound.distinct("shipping.postalCode", {}))
    expect(error).toMatchObject({
      operation: "distinct",
      phase: "result",
      path: "shipping.postalCode",
      storedPath: "shipping_address.postal_code",
      reason: "typeMismatch",
      expected: "string",
      actual: "number",
    })
  })

  it("rejects undefined and later invalid distinct values with their zero-based result index", async () => {
    const definition = api.collection("invalid_distinct_array_orders", {
      id: api.objectId("_id"),
      label: api.string("stored_label"),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const distinct = vi.spyOn(api.Collection.prototype, "distinct")
    try {
      distinct.mockResolvedValueOnce(["valid", undefined])
      const missing = await validationError(bound.distinct("label", {}))
      expect(missing).toMatchObject({
        operation: "distinct",
        phase: "result",
        path: "label",
        storedPath: "stored_label",
        rowIndex: 1,
        reason: "typeMismatch",
        expected: "string",
        actual: "undefined",
      })
      distinct.mockResolvedValueOnce(["valid", 42])
      const laterInvalid = await validationError(bound.distinct("label", {}))
      expect(laterInvalid).toMatchObject({
        operation: "distinct",
        phase: "result",
        path: "label",
        rowIndex: 1,
        expected: "string",
        actual: "number",
      })
    } finally {
      distinct.mockRestore()
    }
  })

  it("uses standard BSON decoding for distinct values despite client useBigInt64", async () => {
    const bigClient = new api.MongoClient(process.env.MONGODB_URI, { useBigInt64: true })
    await bigClient.connect()
    try {
      const bigDb = bigClient.db(first.databaseName)
      const bigId = new api.ObjectId()
      await bigDb
        .collection("distinct_bigint_orders")
        .insertOne({ _id: bigId, amount: api.Long.fromString("45") })
      const typed = api.mongoshape(bigDb, {
        schema: {
          orders: api.collection("distinct_bigint_orders", {
            id: api.objectId("_id"),
            amount: api.number(),
          }),
        },
      }).orders
      expect(await typed.distinct("amount", {})).toEqual([45])
      expect(await bigDb.collection("distinct_bigint_orders").distinct("amount", {})).toEqual([45n])
    } finally {
      await bigClient.close()
    }
  })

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
    ).command.sort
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

    const sort = { amount: -1, id: 1 }
    const query = bound.find({}, { projection: { id: 0, customerId: 1 }, sort, skip: 1, limit: 1 })
    sort.amount = 1
    sort.shipping = 1
    expect(await query.toArray()).toStrictEqual([{ customerId: "first" }])
    expect(await bound.find({}, { skip: 8, limit: 2 }).toArray()).toStrictEqual([])
    expect(await bound.find({}, { skip: 0, limit: 1 }).toArray()).toHaveLength(1)

    await bound.find({}, { sort: { "shipping.postalCode": 1 } }).toArray()
    const nestedSort = commands
      .filter(
        (event) => event.commandName === "find" && event.command.find === "sorted_order_pages",
      )
      .at(-1).command.sort
    expect(nestedSort).toStrictEqual(new Map([["shipping_address.postal_code", 1]]))
  })

  it("limits document sorts to 32 keys", async () => {
    const name = "wide_document_sort"
    const fields = Object.fromEntries(
      Array.from({ length: 32 }, (_, index) => [`field${index}`, api.number()]),
    )
    const values = Object.fromEntries(
      Array.from({ length: 32 }, (_, index) => [`field${index}`, index]),
    )
    const definition = api.collection(name, { id: api.objectId("_id"), ...fields })
    const id = new api.ObjectId()
    await first.collection(name).insertOne({ _id: id, ...values })
    const bound = api.mongoshape(first, { schema: { values: definition } }).values
    const wideSort = Object.fromEntries(
      Array.from({ length: 32 }, (_, index) => [`field${index}`, index % 2 === 0 ? 1 : -1]),
    )

    await expect(bound.find({}, { sort: wideSort }).toArray()).resolves.toStrictEqual([
      { id, ...values },
    ])
    await expect(bound.findOne({}, { sort: wideSort })).resolves.toStrictEqual({ id, ...values })

    const find = vi.spyOn(api.Collection.prototype, "find")
    findOne.mockClear()
    const sort = { id: 1, ...wideSort }
    expect(() => bound.find({}, { sort })).toThrow(
      expect.objectContaining({
        constructor: api.MongoShapeValidationError,
        operation: "find",
        phase: "input",
        path: "sort",
        reason: "invalidSortWidth",
      }),
    )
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
      { batchSize: 1 },
    ]) {
      expect(() => bound.find({}, options)).toThrow(api.MongoShapeValidationError)
      await expect(bound.findOne({}, options)).rejects.toBeInstanceOf(api.MongoShapeValidationError)
    }
    await expect(bound.findOne({}, { skip: 1 })).rejects.toBeInstanceOf(
      api.MongoShapeValidationError,
    )
    await expect(bound.findOne({}, { limit: 1 })).rejects.toBeInstanceOf(
      api.MongoShapeValidationError,
    )
    expect(find).not.toHaveBeenCalled()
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

    expect(() => bound.find({}, { sort })).toThrow(
      expect.objectContaining({ path: "sort.first", reason: "invalidSortDirection" }),
    )
    const firstError = await validationError(bound.findOne({}, { sort }))
    expect(firstError).toMatchObject({
      operation: "findOne",
      phase: "input",
      path: "sort.first",
      reason: "invalidSortDirection",
    })
    expect(firstError).not.toHaveProperty("storedPath")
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
    const unchangedArrayError = await validationError(bound.findOne({}, { sort: { tags: 1 } }))
    expect(unchangedArrayError).toMatchObject({
      path: "sort.tags",
      reason: "unsupportedSort",
      expected: "scalar field path",
      actual: "array",
    })
    expect(unchangedArrayError).not.toHaveProperty("storedPath")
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

  it("maps reusable scalar filters, preserves lazy captures and agrees with direct driver results", async () => {
    const definition = api.collection("scalar_filters", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]),
      note: api.string().nullable(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const docs = [
      { _id: new api.ObjectId(), customer_id: "c1", amount: 10, status: "open", note: null },
      { _id: new api.ObjectId(), customer_id: "c1", amount: 30, status: "paid", note: "gift" },
      { _id: new api.ObjectId(), customer_id: "c2", amount: 70, status: "paid", note: null },
    ]
    await first.collection("scalar_filters").insertMany(docs)
    const byCustomer = (customerId) => ({ customerId })
    const paid = () => ({ status: { $eq: "paid" } })
    const query = { $and: [byCustomer("c1"), { amount: { $gte: 20, $lt: 40 } }, paid()] }
    const lazy = bound.find(query)
    query.$and[0].customerId = "c2"
    const actual = await lazy.toArray()
    expect(actual.map((row) => row.id)).toEqual([docs[1]._id])
    const mappedCommand = commands
      .filter((event) => event.commandName === "find" && event.command.find === "scalar_filters")
      .at(-1)
    expect(mappedCommand.command.filter).toMatchObject({
      $and: [{ customer_id: "c1" }, { amount: { $gte: 20, $lt: 40 } }, { status: { $eq: "paid" } }],
    })
    const direct = await first
      .collection("scalar_filters")
      .find({
        $and: [
          { customer_id: "c1" },
          { amount: { $gte: 20, $lt: 40 } },
          { status: { $eq: "paid" } },
        ],
      })
      .toArray()
    expect(actual.map((row) => row.id)).toEqual(direct.map((row) => row._id))
    expect((await bound.findOne({ customerId: "c2", status: "paid" })).id).toEqual(docs[2]._id)
    expect(await bound.find({ status: { $in: ["open", "paid"] } }).toArray()).toHaveLength(3)
    expect(await bound.find({ status: { $nin: ["open"] } }).toArray()).toHaveLength(2)
    expect(await bound.find({ note: { $exists: true } }).toArray()).toHaveLength(3)
    expect(await bound.find({ customerId: { $gt: "c1" } }).toArray()).toHaveLength(1)
    expect(await bound.find({ status: { $gte: "paid" } }).toArray()).toHaveLength(2)
    expect(await bound.find({}).toArray()).toHaveLength(3)
    const orResult = await bound
      .find({ $or: [{ customerId: "c2" }, { amount: { $lte: 10 } }] })
      .toArray()
    expect(orResult).toHaveLength(2)
    const orCommand = commands
      .filter((event) => event.commandName === "find" && event.command.find === "scalar_filters")
      .at(-1)
    expect(orCommand.command.filter).toStrictEqual({
      $or: [{ customer_id: "c2" }, { amount: { $lte: 10 } }],
    })
    const directOrResult = await first
      .collection("scalar_filters")
      .find({ $or: [{ customer_id: "c2" }, { amount: { $lte: 10 } }] })
      .toArray()
    expect(orResult.map((row) => row.id.toHexString()).sort()).toEqual(
      directOrResult.map((row) => row._id.toHexString()).sort(),
    )
    const nested = await bound
      .find({
        $and: [{ status: "paid" }, { $or: [{ customerId: "c1" }, { amount: { $gte: 70 } }] }],
      })
      .toArray()
    const nestedCommand = commands
      .filter((event) => event.commandName === "find" && event.command.find === "scalar_filters")
      .at(-1)
    expect(nestedCommand.command.filter).toStrictEqual({
      $and: [{ status: "paid" }, { $or: [{ customer_id: "c1" }, { amount: { $gte: 70 } }] }],
    })
    const nestedDirect = await first
      .collection("scalar_filters")
      .find({
        $and: [{ status: "paid" }, { $or: [{ customer_id: "c1" }, { amount: { $gte: 70 } }] }],
      })
      .toArray()
    expect(nested.map((row) => row.id.toHexString()).sort()).toEqual(
      nestedDirect.map((row) => row._id.toHexString()).sort(),
    )

    const reusable = { customerId: "c3" }
    const captured = bound.find(reusable)
    reusable.customerId = "c1"
    const freshId = new api.ObjectId()
    await first
      .collection("scalar_filters")
      .insertOne({ _id: freshId, customer_id: "c3", amount: 5, status: "open", note: null })
    expect((await captured.toArray()).map((row) => row.id)).toEqual([freshId])
    expect((await captured.toArray()).map((row) => row.id)).toEqual([freshId])
  })

  it("rejects malformed or hidden scalar conditions synchronously before driver activity", async () => {
    const definition = api.collection("invalid_scalar_filters", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number(),
      note: api.string().nullable(),
      enabled: api.boolean(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const findSpy = vi.spyOn(api.Collection.prototype, "find")
    const invalid = [
      [{ status: "pending" }, "status", undefined],
      [{ customerId: "c1", statuz: "paid" }, "statuz", undefined],
      [{ status: /paid/ }, "status", undefined],
      [{ enabled: { constructor: true } }, "enabled.constructor", undefined],
      [{ enabled: { toString: true } }, "enabled.toString", undefined],
      [{ amount: { $in: [1, "two"] } }, "amount.$in.1", undefined],
      [{ $and: [] }, "$and", undefined],
      [{ $or: [] }, "$or", undefined],
      [{ $or: [{ amount: { $gt: 1 } }, { statuz: "paid" }] }, "$or.1.statuz", undefined],
      [
        {
          $and: [
            { customerId: "c1" },
            { $or: [{ customerId: "c2" }, { customerId: { $in: ["c2"], $bad: true } }] },
          ],
        },
        "$and.1.$or.1.customerId.$bad",
        "$and.1.$or.1.customer_id.$bad",
      ],
      [{ status: { $regex: "paid" } }, "status.$regex", undefined],
      [{ note: { $in: [null] } }, "note.$in.0", undefined],
      [{ customerId: { $nin: ["c1", 4] } }, "customerId.$nin.1", "customer_id.$nin.1"],
      [{ customer_id: "c1" }, "customer_id", undefined],
    ]
    for (const [filter, path, storedPath] of invalid) {
      let error
      expect(() => {
        bound.find(filter)
      }).toThrow(
        expect.objectContaining({
          operation: "find",
          phase: "input",
          path,
          ...(storedPath === undefined ? {} : { storedPath }),
        }),
      )
      try {
        bound.find(filter)
      } catch (caught) {
        error = caught
      }
      expect(error).toBeInstanceOf(api.MongoShapeValidationError)
    }
    expect(findSpy).not.toHaveBeenCalled()
    findSpy.mockRestore()

    const invalidBeforeAccessor = { amount: "bad" }
    Object.defineProperty(invalidBeforeAccessor, "statuz", {
      get() {
        throw new Error("must not run")
      },
    })
    const invalidOperatorBeforeAccessor = { amount: { $in: [1, "bad"] } }
    Object.defineProperty(invalidOperatorBeforeAccessor.amount, "$bad", {
      get() {
        throw new Error("must not run")
      },
    })
    const firstFailures = [
      [invalidBeforeAccessor, "amount"],
      [invalidOperatorBeforeAccessor, "amount.$in.1"],
    ]
    const bothReadFindSpy = vi.spyOn(api.Collection.prototype, "find")
    findOne.mockClear()
    for (const [filter, path] of firstFailures) {
      expect(() => bound.find(filter)).toThrow(
        expect.objectContaining({ operation: "find", phase: "input", path }),
      )
      await expect(bound.findOne(filter)).rejects.toMatchObject({
        operation: "findOne",
        phase: "input",
        path,
      })
    }
    expect(bothReadFindSpy).not.toHaveBeenCalled()
    expect(findOne).not.toHaveBeenCalled()
    bothReadFindSpy.mockRestore()

    const literalName = api.collection("literal_filter_name", {
      id: api.objectId("_id"),
      customer_id: api.string(),
    })
    const literalBound = api.mongoshape(first, { schema: { orders: literalName } }).orders
    expect(() => literalBound.find({ customer_id: "c1" })).not.toThrow()

    const alternate = api.collection("alternate_scalar_mapping", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      customer_id: api.string("legacy_id"),
    })
    const alternateBound = api.mongoshape(first, { schema: { orders: alternate } }).orders
    const alternateId = new api.ObjectId()
    await first
      .collection("alternate_scalar_mapping")
      .insertOne({ _id: alternateId, customer_id: "current", legacy_id: "legacy" })
    expect(
      await alternateBound.findOne({ customerId: "current", customer_id: "legacy" }),
    ).toMatchObject({
      id: alternateId,
      customerId: "current",
      customer_id: "legacy",
    })
  })

  it("validates own filter data for both reads and maps nullable equality operators", async () => {
    const definition = api.collection("hidden_scalar_filters", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      note: api.string().nullable(),
      details: api.object({ label: api.string() }).optional(),
      tags: api.array(api.string()).optional(),
      placedAt: api.date().optional(),
      price: api.decimal128().optional(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const rows = [
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        amount: 1,
        note: null,
        placedAt: new Date("2026-01-01"),
        price: api.Decimal128.fromString("1.5"),
      },
      {
        _id: new api.ObjectId(),
        customer_id: "c2",
        amount: 2,
        note: "gift",
        placedAt: new Date("2026-02-01"),
        price: api.Decimal128.fromString("2.5"),
      },
    ]
    await first.collection("hidden_scalar_filters").insertMany(rows)

    expect(await bound.find({ note: null }).toArray()).toHaveLength(1)
    expect(await bound.find({ note: { $eq: null } }).toArray()).toHaveLength(1)
    expect(await bound.findOne({ note: { $ne: null } })).toMatchObject({ customerId: "c2" })
    expect(await bound.findOne({ note: null })).toMatchObject({ customerId: "c1" })
    expect(await bound.findOne({ note: { $eq: null } })).toMatchObject({ customerId: "c1" })
    expect(await bound.findOne({ note: { $exists: false } })).toBeNull()
    expect(
      await bound
        .find({ customerId: { $in: ["c1"] }, $and: [{ note: { $exists: true } }] })
        .toArray(),
    ).toHaveLength(1)
    expect(
      await bound.find({ details: { $exists: false }, tags: { $exists: false } }).toArray(),
    ).toHaveLength(2)
    expect(await bound.find({ amount: { $in: [] } }).toArray()).toHaveLength(0)
    expect(await bound.find({ amount: { $nin: [] } }).toArray()).toHaveLength(2)
    expect(await bound.find({ note: { $exists: false } }).toArray()).toHaveLength(0)
    const bsonMatches = await bound
      .find({
        placedAt: { $gte: new Date("2026-02-01") },
        price: { $gt: api.Decimal128.fromString("2") },
      })
      .toArray()
    expect(bsonMatches.map((row) => row.id)).toEqual([rows[1]._id])
    const bsonCommand = commands
      .filter(
        (event) => event.commandName === "find" && event.command.find === "hidden_scalar_filters",
      )
      .at(-1)
    expect(bsonCommand.command.filter).toStrictEqual({
      placedAt: { $gte: new Date("2026-02-01") },
      price: { $gt: api.Decimal128.fromString("2") },
    })
    const bsonDirect = await first
      .collection("hidden_scalar_filters")
      .find({
        placedAt: { $gte: new Date("2026-02-01") },
        price: { $gt: api.Decimal128.fromString("2") },
      })
      .toArray()
    expect(bsonMatches.map((row) => row.id)).toEqual(bsonDirect.map((row) => row._id))
    const hiddenKey = Symbol("hidden")
    const hiddenTop = { note: "gift" }
    Object.defineProperty(hiddenTop, hiddenKey, { value: true })
    const hiddenOperator = { note: { $eq: "gift" } }
    Object.defineProperty(hiddenOperator.note, "$regex", { value: "gift" })
    const hiddenBranch = { $or: [{ customerId: "c1" }, { amount: 2 }] }
    Object.defineProperty(hiddenBranch.$or[1], "statuz", { value: "paid" })
    const invalid = [
      [hiddenTop, "filter", undefined],
      [hiddenOperator, "note.$regex", undefined],
      [hiddenBranch, "$or.1.statuz", undefined],
    ]
    const findSpy = vi.spyOn(api.Collection.prototype, "find")
    findOne.mockClear()
    for (const [filter, path, storedPath] of invalid) {
      expect(() => bound.find(filter)).toThrow(
        expect.objectContaining({
          operation: "find",
          phase: "input",
          path,
          ...(storedPath === undefined ? {} : { storedPath }),
        }),
      )
      await expect(bound.findOne(filter)).rejects.toMatchObject({
        operation: "findOne",
        phase: "input",
        path,
        ...(storedPath === undefined ? {} : { storedPath }),
      })
    }
    await expect(bound.findOne({ amount: { $eq: null } })).rejects.toMatchObject({
      path: "amount.$eq",
      phase: "input",
    })
    expect(() => bound.find({ amount: { $ne: null } })).toThrow(
      expect.objectContaining({ path: "amount.$ne", phase: "input" }),
    )
    expect(() => bound.find({ details: { $eq: { label: "x" } } })).toThrow(
      expect.objectContaining({ path: "details", phase: "input" }),
    )
    expect(findSpy).not.toHaveBeenCalled()
    expect(findOne).not.toHaveBeenCalled()
  })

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
    expect(input[0].addresses[0]).toEqual({ postalCode: "10100" })
    const rows = await Promise.all(ids.map((id) => bound.findOne({ id })))
    expect(rows[0]).toMatchObject({
      tags: ["sale", null],
      addresses: [{ postalCode: "10100", country: "US" }, null],
    })
    expect(rows[1]).toMatchObject({ tags: null, addresses: [] })
    expect(rows[2]).toMatchObject({ tags: [], addresses: null })
    expect(rows[3]).not.toHaveProperty("tags")
    expect(rows[4].tags).toEqual([null])
    expect(rows[5].tags).toEqual(["sale"])
    const directRows = await Promise.all(
      ids.map((id) => first.collection("array-orders").findOne({ _id: id })),
    )
    expect(directRows[0].tags).toEqual(["sale", null])
    expect(directRows[1].tags).toBeNull()
    expect(directRows[2].tags).toEqual([])
    expect(Object.hasOwn(directRows[3], "tags")).toBe(false)
    expect(directRows[4].tags).toEqual([null])
    expect(directRows[5].tags).toEqual(["sale"])
    const stored = await first.collection("array-orders").findOne({ _id: ids[0] })
    expect(stored.addresses).toEqual([{ postal_code: "10100", country: "US" }, null])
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
    await expect(bound.findOne({ tags: ["sale"] })).rejects.toMatchObject({
      reason: "unsupportedFilter",
      path: "tags",
    })
  })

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
    expect(mapped.command.filter).toStrictEqual({ "shipping_address.postal_code": "10558" })
    const savedPostalFilter = { "shipping.postalCode": "10558" }
    const returnedPostalFilter = (postalCode) => ({ "shipping.postalCode": postalCode })
    expect(await bound.find(savedPostalFilter).toArray()).toMatchObject([{ id: ids[2] }])
    expect(await bound.find(returnedPostalFilter("11527")).toArray()).toMatchObject([
      { id: ids[3] },
    ])
    expect(await bound.find({ shipping: { $hasValue: true } }).toArray()).toHaveLength(3)
    expect(await bound.find({ shipping: { $ne: null } }).toArray()).toHaveLength(3)
    expect((await bound.find({ shipping: null }).toArray()).map((row) => row.id).sort()).toEqual(
      [ids[0], ids[1]].sort(),
    )
    expect(
      (await bound.find({ shipping: { $eq: null } }).toArray()).map((row) => row.id).sort(),
    ).toEqual([ids[0], ids[1]].sort())
    expect(await bound.find({ shipping: { $exists: false, $hasValue: true } }).toArray()).toEqual(
      [],
    )
    expect(await bound.find({ shipping: { $hasValue: true, $exists: false } }).toArray()).toEqual(
      [],
    )
    expect(
      (await bound.find({ shipping: { $isNull: true } }).toArray()).map((row) => row.id),
    ).toEqual([ids[1]])
    expect((await bound.find({ tags: { $exists: false } }).toArray()).map((row) => row.id)).toEqual(
      [ids[0]],
    )
    expect((await bound.find({ tags: { $isNull: true } }).toArray()).map((row) => row.id)).toEqual([
      ids[1],
    ])
    expect(
      (await bound.find({ tags: { $contains: null } }).toArray()).map((row) => row.id),
    ).toEqual([ids[3]])
    const savedNonNullContains = { tags: { $contains: "sale" } }
    const savedNullContains = { tags: { $contains: null } }
    const returnedContains = (value) => ({ tags: { $contains: value } })
    expect(await bound.find(savedNonNullContains).toArray()).toMatchObject([{ id: ids[4] }])
    expect(await bound.findOne(savedNonNullContains)).toMatchObject({ id: ids[4] })
    expect(await bound.find(returnedContains(null)).toArray()).toMatchObject([{ id: ids[3] }])
    expect(await bound.findOne(returnedContains(null))).toMatchObject({ id: ids[3] })
    expect(await bound.find(savedNullContains).toArray()).toMatchObject([{ id: ids[3] }])
    expect(await bound.findOne(savedNullContains)).toMatchObject({ id: ids[3] })
    expect(await bound.find(returnedContains("sale")).toArray()).toMatchObject([{ id: ids[4] }])
    expect(await bound.findOne(returnedContains("sale"))).toMatchObject({ id: ids[4] })
    expect(
      (await bound.find({ tags: { $exists: true, $contains: null } }).toArray()).map(
        (row) => row.id,
      ),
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
    expect(() => bound.find({ "shipping_address.postal_code": "10558" })).toThrow(
      expect.objectContaining({ reason: "unknownField", path: "shipping_address.postal_code" }),
    )
    expect(() => bound.find({ "tags.0": null })).toThrow(
      expect.objectContaining({ reason: "unsupportedFilter", path: "tags.0" }),
    )
    expect(() => bound.find({ tags: { $isNull: false } })).toThrow(
      expect.objectContaining({ reason: "unsupportedOperator", path: "tags.$isNull" }),
    )
    expect(() => bound.find({ shipping: { $hasValue: false } })).toThrow(
      expect.objectContaining({ reason: "unsupportedOperator", path: "shipping.$hasValue" }),
    )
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
      expect(() => bound.find(badFilter)).toThrow(expect.objectContaining({ path, reason }))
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

    const filter = { tags: { $all: ["sale", "vip"], $size: 2 } }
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
      (await bound.find({ tags: { $all: ["sale"] } }).toArray())
        .map((row) => String(row.id))
        .sort(),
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
      bound.updateOne({ tags: { $size: -1 } }, { $set: { tags: [] } }),
    ).rejects.toMatchObject({
      path: "tags.$size",
      reason: "typeMismatch",
    })
    await expect(bound.deleteOne({ tags: { $size: -1 } })).rejects.toMatchObject({
      path: "tags.$size",
      reason: "typeMismatch",
    })
    const sparse = []
    sparse.length = 1
    expect(() => bound.find({ tags: { $all: sparse } })).toThrow(
      expect.objectContaining({ path: "tags.$all.0", reason: "sparseArray" }),
    )
    expect(() => bound.find({ tags: { $all: [] } })).toThrow(
      expect.objectContaining({ path: "tags.$all", reason: "invalidFilter" }),
    )
    const extraKeyList = ["sale"]
    Object.defineProperty(extraKeyList, "extra", { value: true })
    expect(() => bound.find({ tags: { $all: extraKeyList } })).toThrow(
      expect.objectContaining({ path: "tags.$all", reason: "invalidArray" }),
    )
    expect(() => bound.find({ tags: { $all: [null] } })).toThrow(
      expect.objectContaining({ path: "tags.$all.0", reason: "typeMismatch" }),
    )
    expect(() => bound.find({ tags: { $all: ["pending"] } })).toThrow(
      expect.objectContaining({ path: "tags.$all.0", reason: "typeMismatch" }),
    )
    expect(
      commands.filter((event) => ["find", "count", "update", "delete"].includes(event.commandName)),
    ).toHaveLength(callsBeforeInvalid)

    await native.deleteMany({})
  })

  it("requires one embedded array element to satisfy every mapped scalar condition", async () => {
    const definition = api.collection("array-element-filters", {
      id: api.objectId("_id"),
      addresses: api
        .array(
          "address_list",
          api.object({
            country: api.oneOf(["GR", "US"]),
            postalCode: api.string("postal_code").nullable().optional(),
          }),
        )
        .optional(),
      shipping: api
        .object("shipping_address", { postalCode: api.string("shipping_postal_code") })
        .nullable()
        .optional(),
      tags: api.array("labels", api.string()),
    })
    const bound = api.mongoshape(first, { schema: { elementOrders: definition } }).elementOrders
    const native = first.collection("array-element-filters")
    const ids = await Promise.all([
      bound.insertOne({
        addresses: [
          { country: "GR", postalCode: "11527" },
          { country: "US", postalCode: "10558" },
        ],
        tags: ["sale", "vip"],
      }),
      bound.insertOne({
        addresses: [
          { country: "GR", postalCode: "10558" },
          { country: "US", postalCode: "10001" },
        ],
        tags: ["sale", "vip"],
      }),
      bound.insertOne({ tags: ["sale", "vip"] }),
    ])
    const filter = {
      addresses: { $elemMatch: { country: "GR", postalCode: { $gte: "10558", $lt: "10559" } } },
      tags: { $all: ["sale", "vip"], $size: 2 },
    }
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
      (await bound.find({ tags: { $contains: "sale", $all: ["sale", "vip"], $size: 2 } }).toArray())
        .map((row) => row.id)
        .toSorted(),
    ).toEqual([ids[0], ids[1], ids[2]].toSorted())
    expect(
      await bound
        .find({ tags: { $contains: "missing", $all: ["sale", "vip"], $size: 2 } })
        .toArray(),
    ).toEqual([])
    let elementOwnKeysCalls = 0
    const changingElement = new Proxy(
      { country: "GR" },
      {
        ownKeys(target) {
          elementOwnKeysCalls += 1
          return elementOwnKeysCalls === 1 ? Reflect.ownKeys(target) : []
        },
      },
    )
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

    const invalidFilters = [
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
        { addresses: { $elemMatch: { country: { $in: ["GR"] } } } },
        "addresses.$elemMatch.country.$in",
        "unsupportedOperator",
        "address_list.$elemMatch.country.$in",
      ],
      [
        { addresses: { $elemMatch: { postalCode: { $eq: "10558", $in: ["x"] } } } },
        "addresses.$elemMatch.postalCode.$in",
        "unsupportedOperator",
        "address_list.$elemMatch.postal_code.$in",
      ],
      [
        { addresses: { $elemMatch: { postalCode: { $eq: "10558", typo: true } } } },
        "addresses.$elemMatch.postalCode.typo",
        "unsupportedOperator",
        "address_list.$elemMatch.postal_code.typo",
      ],
      [{ tags: { $all: ["sale", "vip", 42] } }, "tags.$all.2", "typeMismatch", "labels.$all.2"],
      [
        { tags: { $elemMatch: { country: "GR" } } },
        "tags.$elemMatch",
        "unsupportedOperator",
        "labels.$elemMatch",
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
      if (storedPath !== undefined) expected.storedPath = storedPath
      expect(() => bound.find(invalid)).toThrow(expect.objectContaining(expected))
      const asyncExpected = { ...expected, operation: "findOne" }
      await expect(bound.findOne(invalid)).rejects.toMatchObject(asyncExpected)
    }
    const savedAllWithExtra = ["sale", "vip"]
    Object.defineProperty(savedAllWithExtra, "unexpected", { value: true, enumerable: true })
    expect(() => bound.find({ tags: { $all: savedAllWithExtra } })).toThrow(
      expect.objectContaining({ path: "tags.$all", reason: "invalidArray" }),
    )
    const copied = { addresses: { $elemMatch: { country: "GR", postalCode: "10558" } } }
    expect((await bound.find(copied).toArray()).map((row) => row.id)).toEqual([ids[1]])
    const invalidAlternative = {
      $elemMatch: { country: "GR", postalCode: { $eq: "10558", $in: ["x"] } },
    }
    expect(() => bound.find({ addresses: invalidAlternative })).toThrow(
      expect.objectContaining({
        path: "addresses.$elemMatch.postalCode.$in",
        reason: "unsupportedOperator",
      }),
    )
    await expect(
      bound.updateOne(
        { addresses: { $elemMatch: { country: "GR", postalCode: "10558" } } },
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
    }
    await expect(
      bound.updateMany(writeFilter, { $set: { tags: ["ready"] } }),
    ).resolves.toMatchObject({
      matchedCount: 2,
      modifiedCount: 2,
    })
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

  it("keeps optional embedded presence and null checks precise in logical filters", async () => {
    const definition = api.collection("optional_embedded_filters", {
      id: api.objectId("_id"),
      address: api.object("address_doc", { postalCode: api.string("postal_code") }).optional(),
    })
    const bound = api.mongoshape(first, {
      schema: { optionalEmbeddedFilters: definition },
    }).optionalEmbeddedFilters
    const ids = await Promise.all([
      bound.insertOne({}),
      bound.insertOne({ address: { postalCode: "10558" } }),
    ])
    expect(
      (await bound.find({ address: { $hasValue: true } }).toArray()).map((row) => row.id),
    ).toEqual([ids[1]])
    expect(
      (await bound.find({ $or: [{ address: { $hasValue: true } }, { id: ids[0] }] }).toArray())
        .map((row) => row.id)
        .sort(),
    ).toEqual([...ids].sort())

    const findSpy = vi.spyOn(api.Collection.prototype, "find")
    const accessorFilter = {}
    Object.defineProperty(accessorFilter, "address.postalCode", {
      get() {
        throw new Error("must not invoke filter getters")
      },
    })
    expect(() => bound.find(accessorFilter)).toThrow(
      expect.objectContaining({
        path: "address.postalCode",
        storedPath: "address_doc.postal_code",
        reason: "invalidFilter",
      }),
    )
    const unknownAccessor = {}
    Object.defineProperty(unknownAccessor, "address.postal_code", {
      get() {
        throw new Error("must not run")
      },
    })
    let unknownError
    try {
      bound.find(unknownAccessor)
    } catch (error) {
      unknownError = error
    }
    expect(unknownError).toMatchObject({ path: "address.postal_code", reason: "invalidFilter" })
    expect(unknownError).not.toHaveProperty("storedPath")
    expect(() => bound.find({ address: { $ne: null } })).toThrow(
      expect.objectContaining({ path: "address", reason: "unsupportedFilter" }),
    )
    expect(findSpy).not.toHaveBeenCalled()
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
    const sparse = []
    sparse[1] = "x"
    for (const input of [
      { tags: undefined },
      { tags: [undefined] },
      { tags: sparse },
      { tags: Object.assign(["ok"], { hidden: true }) },
      { tags: null },
      { strict: [null] },
    ]) {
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

  it("compiles the strict TypeScript fixtures and runs the emitted lookup in Node", () => {
    app.runLookup()
  }, 60_000)

  it("runs the compiled paid-order example in both installed applications", async () => {
    const expectedDriver = process.env.MONGOSHAPE_DRIVER_VERSION ?? "8.0.0"
    const expectedTypescript = process.env.MONGOSHAPE_TYPESCRIPT_VERSION ?? "5.9.3"
    const expectedNodeTypes = process.env.MONGOSHAPE_NODE_TYPES_VERSION
    const nodeMajor = process.versions.node.split(".")[0]
    expect(app.appDriver).toBe(app.packageDriver)
    expect(app.metadata.engines.node).toBe("^22.24.0 || ^24.0.0 || ^26.0.0")
    expect(app.metadata.peerDependencies.mongodb).toBe("^7.6.0 || ^8.0.0")
    expect(app.driverVersion).toBe(expectedDriver)
    expect(app.typescriptVersion).toBe(expectedTypescript)
    if (expectedNodeTypes) expect(app.nodeTypesVersion).toBe(expectedNodeTypes)
    expect(app.nodeTypesVersion.split(".")[0]).toBe(nodeMajor)
    expect(app.installedPackage.dependencies.mongodb).toBe(expectedDriver)
    expect(shopApp.driverAfter.packagePath).toBe(shopApp.driverBefore.packagePath)
    expect(shopApp.driverAfter.version).toBe(shopApp.driverBefore.version)
    expect(shopApp.appDriverPath).toBe(shopApp.packageDriverPath)
    expect(shopApp.driverAfter.version).toBe(expectedDriver)
    expect(shopApp.appPackage.dependencies.mongodb).toBe(expectedDriver)
    expect(shopApp.typescriptVersion).toBe(expectedTypescript)
    if (expectedNodeTypes) expect(shopApp.nodeTypesVersion).toBe(expectedNodeTypes)
    expect(shopApp.nodeTypesVersion.split(".")[0]).toBe(nodeMajor)
    app.runPaidOrders()
    shopApp.runPaidOrders()
    expect(app.getCompilationCount()).toBe(1)
    expect(shopApp.getCompilationCount()).toBe(1)
    const editor = await verifyEditor(shopApp.consumerDirectory)
    expect(editor.compiler).toBe(expectedTypescript)
    if (process.env.MONGOSHAPE_RELEASE_VERSION_FILE)
      await writeFile(
        process.env.MONGOSHAPE_RELEASE_VERSION_FILE,
        JSON.stringify({
          node: process.versions.node,
          typescript: app.typescriptVersion,
          nodeTypes: app.nodeTypesVersion,
          module: process.env.MONGOSHAPE_MODULE_MODE ?? "nodenext",
          packageVersion: app.metadata.version,
          peerRange: app.metadata.peerDependencies.mongodb,
          engineRange: app.metadata.engines.node,
          freshDriver: app.driverVersion,
          shopDriverBefore: shopApp.driverBefore.version,
          shopDriverAfter: shopApp.driverAfter.version,
          editor: {
            elapsedMs: editor.elapsedMs,
            diagnostics: editor.diagnostics.length,
            completionContexts: editor.completions.map(({ context }) => context),
            manualReview: editor.manualReview.reviewRecord,
          },
        }),
      )
  }, 60_000)

  it("binds only schema keys and rejects invalid bindings without database work", () => {
    const { mongoshape } = api
    expect(Object.keys(mongoshape(first, { schema: { shopOrders: orders } }))).toEqual([
      "shopOrders",
    ])
    expect(() => mongoshape(first, { schema: { a: orders, b: orders } })).toThrow()
    expect(() => mongoshape(first, { schema: { bad: {} } })).toThrow()
    expect(() => mongoshape(first, { schema: { bad: { ...orders } } })).toThrow()
    expect(findOne).not.toHaveBeenCalled()
    expect(commands).toHaveLength(0)
  })

  it("maps id to _id and forwards the same session to the orders command", async () => {
    const session = client.startSession()
    try {
      const match = await bind(first).findOne({ id }, { session })
      expect(match).toStrictEqual({ id, customerId: "c1", amount: 65 })
      expect(findOne).toHaveBeenCalledTimes(1)
      const [filter, options] = findOne.mock.calls[0]
      expect(filter).toEqual({ _id: id })
      expect(options.session).toBe(session)
      const { command } = commands.find((event) => event.commandName === "find")
      expect(command.$db).toBe(first.databaseName)
      expect(command.find).toBe("orders")
      expect(command.filter).toEqual({ _id: id })
      expect(command.lsid).toEqual(session.id)
    } finally {
      await session.endSession()
    }
  })

  it("captures a find selection and opens a fresh session cursor for each consumption", async () => {
    const definition = api.collection("lazy_find_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      placedAt: api.date("placed_at"),
    })
    const bound = api.mongoshape(first, { schema: { lazyFindOrders: definition } }).lazyFindOrders
    const native = first.collection("lazy_find_orders")
    const placedAt = new Date("2026-02-01T00:00:00Z")
    await native.insertMany([
      { _id: new api.ObjectId(), customer_id: "c1", amount: 10, placed_at: placedAt },
      { _id: new api.ObjectId(), customer_id: "c2", amount: 20, placed_at: placedAt },
    ])
    const filter = { customerId: "c1", placedAt }
    const session = client.startSession()
    const { spy: observedFind, cursors } = observeFindCursors()
    try {
      expect(() => bound.find({ customerId: 42 })).toThrow(api.MongoShapeValidationError)
      expect(observedFind).not.toHaveBeenCalled()
      const query = bound.find(filter, { session })
      expect(observedFind).not.toHaveBeenCalled()
      filter.customerId = "c2"
      placedAt.setTime(Date.parse("2026-02-02T00:00:00Z"))
      await native.insertOne({
        _id: new api.ObjectId(),
        customer_id: "c1",
        amount: 30,
        placed_at: new Date("2026-02-01T00:00:00Z"),
      })

      const rows = await query.toArray()
      expect(rows.map((row) => row.amount).sort((a, b) => a - b)).toEqual([10, 30])
      expect(cursors).toHaveLength(1)
      expect(cursors[0].close).toHaveBeenCalledTimes(1)
      expect(observedFind.mock.calls[0][1].session).toBe(session)
      const [{ command: firstCommand }] = commands.filter(
        (event) => event.commandName === "find" && event.command.find === "lazy_find_orders",
      )
      expect(firstCommand.filter).toEqual({
        customer_id: "c1",
        placed_at: new Date("2026-02-01T00:00:00Z"),
      })
      expect(firstCommand.lsid).toEqual(session.id)

      session.startTransaction()
      await native.insertOne(
        {
          _id: new api.ObjectId(),
          customer_id: "c1",
          amount: 40,
          placed_at: new Date("2026-02-01T00:00:00Z"),
        },
        { session },
      )
      expect((await query.toArray()).map((row) => row.amount).sort((a, b) => a - b)).toEqual([
        10, 30, 40,
      ])
      await session.commitTransaction()

      let yielded = 0
      for await (const row of query) {
        expect(row.customerId).toBe("c1")
        yielded++
        break
      }
      expect(yielded).toBe(1)
      expect(cursors).toHaveLength(3)
      expect(new Set(cursors.map(({ cursor }) => cursor)).size).toBe(3)
      for (const [, options] of observedFind.mock.calls) expect(options.session).toBe(session)
      expect(cursors.every(({ close }) => close.mock.calls.length === 1)).toBe(true)
      const finds = commands.filter(
        (event) => event.commandName === "find" && event.command.find === "lazy_find_orders",
      )
      expect(finds).toHaveLength(3)
      expect(finds.map((event) => event.command.lsid)).toEqual([session.id, session.id, session.id])
      expect(finds[0].command).not.toHaveProperty("txnNumber")
      expect(finds[1].command).toMatchObject({ autocommit: false })
      expect(finds[2].command).not.toHaveProperty("txnNumber")
    } finally {
      await session.endSession()
    }
  })

  it("supports unfiltered and empty-filter finds and closes on exhaustion", async () => {
    const definition = api.collection("lazy_find_empty", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
    })
    const bound = api.mongoshape(first, { schema: { lazyFindEmpty: definition } }).lazyFindEmpty
    const { spy: findSpy, cursors } = observeFindCursors()
    const emptySession = client.startSession()
    const commandStart = commands.length
    try {
      const noRows = await bound.find().toArray()
      expect(noRows).toEqual([])
      let iterations = 0
      for await (const _row of bound.find({}, { session: emptySession })) iterations++
      expect(iterations).toBe(0)
      const emptyCommands = commands
        .slice(commandStart)
        .filter((event) => event.commandName === "find" && event.command.find === "lazy_find_empty")
      expect(emptyCommands).toHaveLength(2)
      expect(emptyCommands[1].command.lsid).toEqual(emptySession.id)
      expect(findSpy.mock.calls[0][1].session).toBeUndefined()
      expect(findSpy.mock.calls[1][1].session).toBe(emptySession)
    } finally {
      await emptySession.endSession()
    }
    expect(findSpy).toHaveBeenCalledTimes(2)
    expect(findSpy.mock.calls.map(([filter]) => filter)).toEqual([{}, {}])
    expect(cursors).toHaveLength(2)
    expect(new Set(cursors.map(({ cursor }) => cursor)).size).toBe(2)
    expect(cursors.every(({ close }) => close.mock.calls.length === 1)).toBe(true)
  })

  it("closes an early find when unread batches remain", async () => {
    const batchDefinition = api.collection("lazy_find_batches", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
    })
    const batchBound = api.mongoshape(first, {
      schema: { lazyFindBatches: batchDefinition },
    }).lazyFindBatches
    const { cursors } = observeFindCursors()
    await first.collection("lazy_find_batches").insertMany(
      Array.from({ length: 150 }, (_, index) => ({
        _id: new api.ObjectId(),
        customer_id: `c${index}`,
        amount: index,
      })),
    )
    const killStart = commands.length
    for await (const _row of batchBound.find()) break
    expect(
      commands
        .slice(killStart)
        .some(
          (event) =>
            event.commandName === "killCursors" &&
            event.command.cursors?.some((cursorId) => !cursorId.isZero()),
        ),
    ).toBe(true)
    expect(cursors).toHaveLength(1)
    expect(cursors[0].close).toHaveBeenCalledTimes(1)
  })

  it("closes an early aggregate when unread batches remain", async () => {
    const name = "lazy_aggregate_batches"
    const definition = api.collection(name, {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
    })
    await first.collection(name).insertMany(
      Array.from({ length: 150 }, (_, index) => ({
        _id: new api.ObjectId(),
        customer_id: `c${String(index).padStart(3, "0")}`,
        amount: 1,
      })),
    )
    const session = client.startSession()
    const aggregate = api
      .mongoshape(first, { schema: { values: definition } })
      .values.aggregate({ session })
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .sort({ _id: 1 })
    const commandStart = commands.length
    try {
      let firstCustomer
      for await (const row of aggregate) {
        firstCustomer = row._id
        break
      }
      expect(firstCustomer).toBe("c000")
      const observed = commands.slice(commandStart)
      const aggregateCommand = observed.find(
        (event) => event.commandName === "aggregate" && event.command.aggregate === name,
      )
      expect(aggregateCommand?.command.lsid).toEqual(session.id)
      expect(
        observed.some(
          (event) =>
            event.commandName === "killCursors" &&
            event.command.killCursors === name &&
            event.command.cursors?.some((cursorId) => !cursorId.isZero()),
        ),
      ).toBe(true)
    } finally {
      await session.endSession()
    }
  })

  it("uses standard BSON promotion regardless of the client useBigInt64 setting", async () => {
    const definition = api.collection("lazy_find_bson", {
      id: api.objectId("_id"),
      amount: api.number(),
    })
    const native = first.collection("lazy_find_bson")
    const decodeId = new api.ObjectId()
    await native.insertOne({ _id: decodeId, amount: api.Long.fromString("45") })
    const bigintNativeDb = client.db(first.databaseName, { useBigInt64: true })
    const bigintDb = api.mongoshape(bigintNativeDb, {
      schema: { lazyFindBson: definition },
    }).lazyFindBson
    expect((await bigintDb.find({ id: decodeId }).toArray())[0]?.amount).toBe(45)
    expect((await bigintDb.findOne({ id: decodeId }))?.amount).toBe(45)
    expect(
      (await bigintNativeDb.collection("lazy_find_bson").findOne({ _id: decodeId })).amount,
    ).toBe(45n)
  })

  it("preserves primary driver errors and surfaces standalone close errors", async () => {
    const definition = api.collection("lazy_find_failures", {
      id: api.objectId("_id"),
      amount: api.number(),
    })
    const bound = api.mongoshape(first, {
      schema: { lazyFindFailures: definition },
    }).lazyFindFailures
    const { spy: findSpy } = observeFindCursors()
    const driverError = new Error("driver cursor failure")
    const close = vi.fn(async () => {})
    findSpy.mockImplementationOnce(() => ({
      next: async () => {
        throw driverError
      },
      close,
    }))
    await expect(bound.find().toArray()).rejects.toBe(driverError)
    expect(close).toHaveBeenCalledTimes(1)

    const closeError = new Error("cursor close failure")
    findSpy.mockImplementationOnce(() => ({
      next: async () => null,
      close: async () => {
        throw closeError
      },
    }))
    await expect(bound.find().toArray()).rejects.toBe(closeError)

    const primaryError = new Error("primary driver failure")
    findSpy.mockImplementationOnce(() => ({
      next: async () => {
        throw primaryError
      },
      close: async () => {
        throw closeError
      },
    }))
    await expect(bound.find().toArray()).rejects.toBe(primaryError)

    const injectedValidationError = new api.MongoShapeValidationError({
      operation: "consumer",
      phase: "result",
      path: "amount",
      reason: "injected",
      expected: "number",
      actual: "string",
    })
    findSpy.mockImplementationOnce(() => ({
      next: async () => ({ _id: new api.ObjectId(), amount: 12 }),
      close: async () => {},
    }))
    const iterator = bound.find()[Symbol.asyncIterator]()
    expect((await iterator.next()).value.amount).toBe(12)
    await expect(iterator.throw(injectedValidationError)).rejects.toBe(injectedValidationError)
    expect(injectedValidationError).not.toHaveProperty("rowIndex")
  })

  it("rejects an explicit undefined find filter before driver work", () => {
    const definition = api.collection("undefined_find_filter", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
    })
    const bound = api.mongoshape(first, {
      schema: { undefinedFindFilter: definition },
    }).undefinedFindFilter
    const find = vi.spyOn(api.Collection.prototype, "find")
    expect(() => bound.find(undefined)).toThrow(api.MongoShapeValidationError)
    expect(() => bound.find(undefined, {})).toThrow(api.MongoShapeValidationError)
    expect(() => bound.find({}, { session: {} })).toThrow(api.MongoShapeValidationError)
    expect(() => bound.find({}, { limit: 0 })).toThrow(api.MongoShapeValidationError)
    expect(find).not.toHaveBeenCalled()
  })

  it("reports the same mapped third-row failure in array and async consumption", async () => {
    const definition = api.collection("lazy_find_mapped", {
      id: api.objectId("_id"),
      amount: api.number("total_amount"),
    })
    const bound = api.mongoshape(first, { schema: { lazyFindMapped: definition } }).lazyFindMapped
    const native = first.collection("lazy_find_mapped")
    await native.insertMany([
      { _id: new api.ObjectId("000000000000000000000001"), total_amount: 10 },
      { _id: new api.ObjectId("000000000000000000000002"), total_amount: 20 },
      { _id: new api.ObjectId("000000000000000000000003"), total_amount: "private-value" },
    ])
    const { cursors: orderedCursors } = observeFindCursors({ _id: 1 })
    const arrayError = await validationError(bound.find().toArray())
    expect(arrayError).toBeInstanceOf(api.MongoShapeValidationError)
    expect(arrayError).toMatchObject({
      operation: "find",
      phase: "result",
      rowIndex: 2,
      path: "amount",
      storedPath: "total_amount",
      reason: "typeMismatch",
      expected: "number",
      actual: "string",
    })
    expect(arrayError.message).not.toContain("private-value")
    expect(JSON.stringify(arrayError)).not.toContain("private-value")
    expect(orderedCursors[0].close).toHaveBeenCalledTimes(1)
    const delivered = []
    let iterationError
    try {
      for await (const row of bound.find()) delivered.push(row.amount)
    } catch (error) {
      iterationError = error
    }
    expect(delivered).toEqual([10, 20])
    expect(iterationError).toBeInstanceOf(api.MongoShapeValidationError)
    expect(iterationError).toMatchObject({
      operation: "find",
      phase: "result",
      rowIndex: 2,
      path: "amount",
      storedPath: "total_amount",
      reason: "typeMismatch",
      expected: "number",
      actual: "string",
    })
    expect(iterationError.message).not.toContain("private-value")
    expect(JSON.stringify(iterationError)).not.toContain("private-value")
    expect(orderedCursors[1].close).toHaveBeenCalledTimes(1)
  })

  it("inserts required scalar fields and round-trips the driver BSON values", async () => {
    const scalar = api.collection("scalar_orders", {
      id: api.objectId("_id"),
      label: api.string("label_text"),
      amount: api.number(),
      enabled: api.boolean(),
      createdAt: api.date("created_at"),
      status: api.oneOf("status_text", ["open", "paid"]),
      price: api.decimal128(),
      payload: api.binary(),
      token: api.uuid(),
    })
    const bound = api.mongoshape(first, { schema: { scalar } }).scalar
    const createdAt = new Date("2026-03-04T05:06:07.000Z")
    const price = api.Decimal128.fromString("12.50")
    const payload = new api.Binary(Buffer.from([0, 1, 2]))
    const token = new api.UUID()
    const input = {
      label: "kept",
      amount: 45,
      enabled: true,
      createdAt,
      status: "paid",
      price,
      payload,
      token,
    }
    const id = await bound.insertOne(input)
    expect(id).toBeInstanceOf(api.ObjectId)
    expect(input).toStrictEqual({
      label: "kept",
      amount: 45,
      enabled: true,
      createdAt,
      status: "paid",
      price,
      payload,
      token,
    })
    expect(await bound.findOne({ id })).toStrictEqual({
      id,
      label: "kept",
      amount: 45,
      enabled: true,
      createdAt,
      status: "paid",
      price,
      payload,
      token,
    })
    expect(await first.collection("scalar_orders").findOne({ _id: id })).toStrictEqual({
      _id: id,
      label_text: "kept",
      amount: 45,
      enabled: true,
      created_at: createdAt,
      status_text: "paid",
      price,
      payload,
      token,
    })
  })

  it("inserts an ordered batch and returns generated and supplied IDs in input order", async () => {
    const bound = bind(first)
    const suppliedId = new api.ObjectId()
    const firstInput = { customerId: "batch-first", amount: 45 }
    const secondInput = { id: suppliedId, customerId: "batch-second", amount: 30 }
    const session = client.startSession()
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
    try {
      const ids = await bound.insertMany([firstInput, secondInput], { session })
      expect(ids).toHaveLength(2)
      expect(ids[0]).toBeInstanceOf(api.ObjectId)
      expect(ids[1]).toBe(suppliedId)
      expect(await first.collection("orders").findOne({ _id: ids[0] })).toStrictEqual({
        _id: ids[0],
        customer_id: "batch-first",
        amount: 45,
      })
      expect(await first.collection("orders").findOne({ _id: ids[1] })).toStrictEqual({
        _id: suppliedId,
        customer_id: "batch-second",
        amount: 30,
      })
      expect(firstInput).toStrictEqual({ customerId: "batch-first", amount: 45 })
      expect(secondInput).toStrictEqual({ id: suppliedId, customerId: "batch-second", amount: 30 })
      expect(insertSpy).toHaveBeenCalledTimes(1)
      expect(insertSpy.mock.calls[0][1].session).toBe(session)
      const event = commands.findLast((item) => item.commandName === "insert")
      expect(event.command.lsid).toEqual(session.id)
      expect(event.command.ordered).toBe(true)
    } finally {
      insertSpy.mockRestore()
      await session.endSession()
    }
  })

  it("returns the driver's positional IDs only after acknowledgement", async () => {
    const firstId = new api.ObjectId()
    const secondId = new api.ObjectId()
    const insertSpy = vi
      .spyOn(api.Collection.prototype, "insertMany")
      .mockResolvedValueOnce({ acknowledged: true, insertedIds: { 0: firstId, 1: secondId } })
    try {
      await expect(
        bind(first).insertMany([
          { customerId: "driver-id-one", amount: 1 },
          { customerId: "driver-id-two", amount: 2 },
        ]),
      ).resolves.toStrictEqual([firstId, secondId])
      expect(insertSpy).toHaveBeenCalledTimes(1)
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("preflights the whole batch before defaults or driver calls and reports the failing index", async () => {
    let defaultRuns = 0
    const definition = api.collection("batch_preflight", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]).default(() => {
        defaultRuns++
        return "open"
      }),
    })
    const bound = api.mongoshape(first, { schema: { batch: definition } }).batch
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
    try {
      const error = await validationError(
        bound.insertMany([
          { customerId: "valid", amount: 1 },
          { customerId: "invalid", amount: "secret" },
        ]),
      )
      expect(error).toMatchObject({
        operation: "insertMany",
        phase: "input",
        rowIndex: 1,
        path: "amount",
        reason: "typeMismatch",
        expected: "number",
        actual: "string",
      })
      expect(error.message).not.toContain("secret")
      expect(defaultRuns).toBe(0)
      expect(insertSpy).not.toHaveBeenCalled()
      const lateExtra = await validationError(
        bound.insertMany([
          { customerId: "valid-again", amount: 1 },
          { customerId: "hidden", amount: 2, extra: true },
        ]),
      )
      expect(lateExtra).toMatchObject({ phase: "input", rowIndex: 1, path: "extra" })
      const lateUndefined = await validationError(
        bound.insertMany([
          { customerId: "valid-again", amount: 1 },
          { customerId: "undefined", amount: 2, status: undefined },
        ]),
      )
      expect(lateUndefined).toMatchObject({ phase: "input", rowIndex: 1, path: "status" })
      const lateMissing = await validationError(
        bound.insertMany([
          { customerId: "valid-again", amount: 1 },
          { customerId: "missing-required" },
        ]),
      )
      expect(lateMissing).toMatchObject({
        phase: "input",
        rowIndex: 1,
        path: "amount",
        reason: "missingField",
      })
      const unsupportedOrdered = await validationError(
        bound.insertMany([{ customerId: "unsupported-option", amount: 1 }], {
          ordered: false,
        }),
      )
      expect(unsupportedOrdered).toMatchObject({
        operation: "insertMany",
        phase: "input",
        path: "ordered",
      })
      const sparse = []
      sparse.length = 2
      sparse[1] = { customerId: "sparse", amount: 2 }
      const sparseError = await validationError(bound.insertMany(sparse))
      expect(sparseError).toMatchObject({ phase: "input", rowIndex: 0, path: "inputs.0" })
      const lateAccessor = [{ customerId: "earlier-invalid", amount: "secret" }]
      Object.defineProperty(lateAccessor, "1", {
        get: () => ({ customerId: "accessor", amount: 1 }),
      })
      lateAccessor.length = 2
      const earlierError = await validationError(bound.insertMany(lateAccessor))
      expect(earlierError).toMatchObject({
        phase: "input",
        rowIndex: 0,
        path: "amount",
        reason: "typeMismatch",
      })
      expect(defaultRuns).toBe(0)
      expect(insertSpy).not.toHaveBeenCalled()
      await expect(bound.insertMany([])).rejects.toMatchObject({
        operation: "insertMany",
        phase: "input",
        path: "inputs",
      })
      expect(defaultRuns).toBe(0)
      expect(insertSpy).not.toHaveBeenCalled()
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("applies batch defaults once per omission with independent mutable values", async () => {
    let factoryRuns = 0
    const definition = api.collection("batch_defaults", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      tags: api.array(api.string()).default(() => {
        factoryRuns++
        return []
      }),
    })
    const bound = api.mongoshape(first, { schema: { batch: definition } }).batch
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
    try {
      const ids = await bound.insertMany([
        { customerId: "default-one" },
        { customerId: "default-two", tags: ["supplied"] },
        { customerId: "default-three" },
      ])
      expect(ids).toHaveLength(3)
      expect(factoryRuns).toBe(2)
      expect(insertSpy).toHaveBeenCalledTimes(1)
      const [documents, options] = insertSpy.mock.calls[0]
      expect(options.ordered).toBe(true)
      expect(documents.map(({ tags }) => tags)).toEqual([[], ["supplied"], []])
      expect(documents[0].tags).not.toBe(documents[2].tags)
      documents[0].tags.push("mutated")
      expect(documents[2].tags).toEqual([])
      expect(await bound.findOne({ id: ids[2] })).toStrictEqual({
        id: ids[2],
        customerId: "default-three",
        tags: [],
      })
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("reports a bad later default before calling the driver", async () => {
    let runs = 0
    const definition = api.collection("batch_bad_default", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.string().default(() => {
        runs++
        return runs === 1 ? "open" : 42
      }),
    })
    const bound = api.mongoshape(first, { schema: { batch: definition } }).batch
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
    try {
      const error = await validationError(
        bound.insertMany([
          { customerId: "first-default", amount: 1 },
          { customerId: "second-default", amount: 2 },
        ]),
      )
      expect(error).toMatchObject({
        operation: "insertMany",
        phase: "default",
        rowIndex: 1,
        path: "status",
        reason: "typeMismatch",
        expected: "string",
        actual: "number",
      })
      expect(runs).toBe(2)
      expect(insertSpy).not.toHaveBeenCalled()
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("reports mapped nested batch defaults and preserves the failing row", async () => {
    let runs = 0
    const definition = api.collection("batch_nested_default", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      billing: api
        .object("billing_address", { postalCode: api.string("postal_code") })
        .default(() => {
          runs++
          return { postalCode: runs === 1 ? "valid" : 42 }
        }),
    })
    const bound = api.mongoshape(first, { schema: { batch: definition } }).batch
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
    try {
      const error = await validationError(
        bound.insertMany([{ customerId: "first" }, { customerId: "bad-default" }]),
      )
      expect(error).toMatchObject({
        operation: "insertMany",
        phase: "default",
        rowIndex: 1,
        path: "billing.postalCode",
        storedPath: "billing_address.postal_code",
        reason: "typeMismatch",
        expected: "string",
        actual: "number",
      })
      expect(runs).toBe(2)
      expect(insertSpy).not.toHaveBeenCalled()
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("stops ordered batches on duplicate keys and propagates the driver's partial error", async () => {
    const bound = bind(first)
    const duplicateId = new api.ObjectId()
    await first
      .collection("orders")
      .insertOne({ _id: duplicateId, customer_id: "existing", amount: 5 })
    const firstNewId = new api.ObjectId()
    const thirdId = new api.ObjectId()
    let driverFailure
    const driverInsertMany = api.Collection.prototype.insertMany
    const driverSpy = vi
      .spyOn(api.Collection.prototype, "insertMany")
      .mockImplementation(async function (...args) {
        try {
          return await driverInsertMany.apply(this, args)
        } catch (error) {
          driverFailure = error
          throw error
        }
      })
    let failure
    let driverCallCount = 0
    try {
      await bound.insertMany([
        { id: firstNewId, customerId: "batch-new-first", amount: 1 },
        { id: duplicateId, customerId: "batch-duplicate", amount: 2 },
        { id: thirdId, customerId: "batch-new-third", amount: 3 },
      ])
    } catch (error) {
      failure = error
    } finally {
      driverCallCount = driverSpy.mock.calls.length
      driverSpy.mockRestore()
    }
    expect(failure).toBeInstanceOf(api.MongoBulkWriteError)
    expect(failure).toBe(driverFailure)
    expect(failure.code).toBe(11000)
    expect(failure.writeErrors[0].index).toBe(1)
    expect(failure.result.insertedCount).toBe(1)
    expect(driverCallCount).toBe(1)
    expect(await first.collection("orders").findOne({ _id: firstNewId })).toMatchObject({
      customer_id: "batch-new-first",
    })
    expect(await first.collection("orders").findOne({ _id: duplicateId })).toMatchObject({
      customer_id: "existing",
    })
    expect(await first.collection("orders").findOne({ _id: thirdId })).toBeNull()
  })

  it("does not retry or roll back after a controlled network failure", async () => {
    const id = new api.ObjectId()
    const networkFailure = new Error("connection closed after write")
    const driverInsertMany = api.Collection.prototype.insertMany
    const insertSpy = vi
      .spyOn(api.Collection.prototype, "insertMany")
      .mockImplementationOnce(async function (...args) {
        await driverInsertMany.apply(this, args)
        throw networkFailure
      })
    try {
      await expect(
        bind(first).insertMany([{ id, customerId: "network-outcome-unknown", amount: 1 }]),
      ).rejects.toBe(networkFailure)
      expect(insertSpy).toHaveBeenCalledTimes(1)
      expect(await first.collection("orders").findOne({ _id: id })).toMatchObject({
        customer_id: "network-outcome-unknown",
      })
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("rejects an unacknowledged batch result without returning IDs", async () => {
    const insertSpy = vi
      .spyOn(api.Collection.prototype, "insertMany")
      .mockResolvedValueOnce({ acknowledged: false })
    try {
      await expect(
        bind(first).insertMany([{ customerId: "unacknowledged", amount: 1 }]),
      ).rejects.toMatchObject({
        operation: "insertMany",
        phase: "result",
        reason: "unacknowledged",
      })
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("rejects inherited unacknowledged batch concern before defaults or driver calls", async () => {
    let defaultRuns = 0
    const definition = api.collection("batch_unacknowledged", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.string().default(() => {
        defaultRuns++
        return "open"
      }),
    })
    const unacknowledgedClient = new api.MongoClient(process.env.MONGODB_URI, {
      writeConcern: { w: 0 },
    })
    await unacknowledgedClient.connect()
    const bound = api.mongoshape(unacknowledgedClient.db(first.databaseName), {
      schema: { batch: definition },
    }).batch
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertMany")
    try {
      await expect(bound.insertMany([{ customerId: "never" }])).rejects.toMatchObject({
        operation: "insertMany",
        phase: "input",
        path: "writeConcern",
        reason: "unacknowledgedWrite",
      })
      expect(defaultRuns).toBe(0)
      expect(insertSpy).not.toHaveBeenCalled()
    } finally {
      insertSpy.mockRestore()
      await unacknowledgedClient.close()
    }
  })

  it("allows an acknowledged database override and acknowledged transaction over inherited w:0", async () => {
    const unacknowledgedClient = new api.MongoClient(process.env.MONGODB_URI, {
      writeConcern: { w: 0 },
    })
    await unacknowledgedClient.connect()
    const definition = api.collection("batch_acknowledged_override", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
    })
    const db = unacknowledgedClient.db(first.databaseName)
    const bound = api.mongoshape(db, { schema: { batch: definition } }).batch
    const acknowledgedDb = api.mongoshape(
      unacknowledgedClient.db(first.databaseName, { writeConcern: { w: 1 } }),
      { schema: { batch: definition } },
    ).batch
    try {
      const ids = await acknowledgedDb.insertMany([{ customerId: "db-override" }])
      expect(await bound.findOne({ id: ids[0] })).toStrictEqual({
        id: ids[0],
        customerId: "db-override",
      })
      const session = unacknowledgedClient.startSession()
      try {
        session.startTransaction({ writeConcern: { w: "majority" } })
        const transactionIds = await bound.insertMany([{ customerId: "transaction-override" }], {
          session,
        })
        await session.commitTransaction()
        expect(await acknowledgedDb.findOne({ id: transactionIds[0] })).toStrictEqual({
          id: transactionIds[0],
          customerId: "transaction-override",
        })
      } finally {
        await session.endSession()
      }
    } finally {
      await unacknowledgedClient.close()
    }
  })

  it("reuses mapped address fields on insert and full read", async () => {
    const address = { postalCode: api.string("postal_code") }
    const addressOrders = api.collection("address_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]).default("open"),
      shipping: api.object("shipping_address", address).nullable().optional().default(null),
      billing: api.object(address),
    })
    const db = api.mongoshape(first, { schema: { shop: addressOrders } }).shop
    const inserted = await db.insertOne({
      customerId: "address-c1",
      amount: 45,
      billing: { postalCode: "B1" },
    })
    expect(await first.collection("address_orders").findOne({ _id: inserted })).toMatchObject({
      status: "open",
      shipping_address: null,
      billing: { postal_code: "B1" },
    })
    const row = await db.findOne({ id: inserted })
    expect(row).toMatchObject({ status: "open", shipping: null, billing: { postalCode: "B1" } })
    const paidId = await db.insertOne({
      customerId: "address-c2",
      amount: 46,
      status: "paid",
      billing: { postalCode: "B2" },
      shipping: { postalCode: "S2" },
    })
    expect(await first.collection("address_orders").findOne({ _id: paidId })).toStrictEqual({
      _id: paidId,
      customer_id: "address-c2",
      amount: 46,
      status: "paid",
      billing: { postal_code: "B2" },
      shipping_address: { postal_code: "S2" },
    })
    expect(await db.findOne({ id: paidId })).toStrictEqual({
      id: paidId,
      customerId: "address-c2",
      amount: 46,
      status: "paid",
      billing: { postalCode: "B2" },
      shipping: { postalCode: "S2" },
    })
  })

  it("checks supplied nested input before invoking any insert default", async () => {
    let runs = 0
    const addressOrders = api.collection("address_preflight", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]).default(() => {
        runs++
        return "open"
      }),
      billing: api.object({ postalCode: api.string("postal_code") }),
    })
    const db = api.mongoshape(first, { schema: { shop: addressOrders } }).shop
    const before = commands.length
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      const error = await validationError(
        db.insertOne({ customerId: "bad", amount: 1, billing: { postalCode: 42 } }),
      )
      expect(error.path).toBe("billing.postalCode")
      expect(error.storedPath).toBe("billing.postal_code")
      expect(runs).toBe(0)
      expect(insertSpy).not.toHaveBeenCalled()
      expect(
        commands.slice(before).filter((command) => command.commandName === "insert"),
      ).toHaveLength(0)
      const hidden = { postalCode: "x" }
      Object.defineProperty(hidden, "extra", { value: true })
      await expect(
        db.insertOne({ customerId: "hidden", amount: 1, billing: hidden }),
      ).rejects.toMatchObject({ phase: "input", path: "billing.extra", reason: "unknownField" })
      expect(runs).toBe(0)
      expect(insertSpy).not.toHaveBeenCalled()
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("rejects an omitted embedded ID before running defaults or calling the driver", async () => {
    let runs = 0
    const definition = api.collection("embedded_required_id", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      nested: api.object({
        required: api.objectId("_id"),
        label: api.string().default(() => {
          runs++
          return "x"
        }),
      }),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      await expect(
        db.insertOne({ customerId: "nested-id", amount: 1, nested: {} }),
      ).rejects.toMatchObject({ phase: "input", path: "nested.required", storedPath: "nested._id" })
      expect(runs).toBe(0)
      expect(insertSpy).not.toHaveBeenCalled()
    } finally {
      insertSpy.mockRestore()
    }
    const nullable = api.collection("embedded_nullable_id", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      nested: api.object({ key: api.objectId("_id").nullable() }),
    })
    const nullableDb = api.mongoshape(first, { schema: { shop: nullable } }).shop
    const inserted = await nullableDb.insertOne({
      customerId: "nested-null",
      amount: 2,
      nested: {},
    })
    expect(await first.collection("embedded_nullable_id").findOne({ _id: inserted })).toStrictEqual(
      { _id: inserted, customerId: "nested-null", amount: 2, nested: { _id: null } },
    )
  })

  it.each([
    ["required non-null", false, false, false, "reject"],
    ["required nullable", false, true, false, "write-null"],
    ["optional non-null", true, false, false, "omit"],
    ["optional nullable", true, true, false, "omit"],
    ["optional nullable explicit null default", true, true, true, "write-null"],
  ])(
    "matches insert and full-read presence rules for %s",
    async (_label, optional, nullable, explicitNullDefault, omission) => {
      let field = api.object("shipping_address", { postalCode: api.string("postal_code") })
      if (nullable) field = field.nullable()
      if (optional) field = field.optional()
      if (explicitNullDefault) field = field.default(null)
      const definition = api.collection(`presence_${_label.replaceAll(" ", "_")}`, {
        id: api.objectId("_id"),
        shipping: field,
      })
      const db = api.mongoshape(first, { schema: { shop: definition } }).shop
      if (omission === "reject")
        await expect(db.insertOne({})).rejects.toMatchObject({
          phase: "input",
          path: "shipping",
          storedPath: "shipping_address",
        })
      else {
        const id = await db.insertOne({})
        const raw = await first.collection(definition.name).findOne({ _id: id })
        if (omission === "write-null") {
          expect(raw).toHaveProperty("shipping_address", null)
          expect(await db.findOne({ id })).toHaveProperty("shipping", null)
        } else {
          expect(raw).not.toHaveProperty("shipping_address")
          expect(await db.findOne({ id })).not.toHaveProperty("shipping")
        }
      }
      if (!nullable)
        await expect(db.insertOne({ shipping: null })).rejects.toMatchObject({
          phase: "input",
          path: "shipping",
        })
      else {
        const nullId = await db.insertOne({ shipping: null })
        expect(await first.collection(definition.name).findOne({ _id: nullId })).toHaveProperty(
          "shipping_address",
          null,
        )
      }
      await expect(db.insertOne({ shipping: undefined })).rejects.toMatchObject({
        phase: "input",
        path: "shipping",
      })
      const olderId = new api.ObjectId()
      await first.collection(definition.name).insertOne({ _id: olderId })
      if (!optional)
        await expect(db.findOne({ id: olderId })).rejects.toMatchObject({
          phase: "result",
          path: "shipping",
          storedPath: "shipping_address",
        })
      else expect(await db.findOne({ id: olderId })).not.toHaveProperty("shipping")
    },
  )

  it("clones mutable scalar values nested in a constant object default", async () => {
    const source = {
      postalCode: "A",
      changedAt: new Date("2026-01-02T00:00:00Z"),
      payload: new api.Binary(Buffer.from([1, 2])),
    }
    const definition = api.collection("nested_mutable_default", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      address: api
        .object({
          postalCode: api.string("postal_code"),
          changedAt: api.date(),
          payload: api.binary(),
        })
        .default(source),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const spy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      await db.insertOne({ customerId: "first", amount: 1 })
      await db.insertOne({ customerId: "second", amount: 2 })
      const a = spy.mock.calls[0][0].address,
        b = spy.mock.calls[1][0].address
      expect(a.changedAt).not.toBe(b.changedAt)
      expect(a.payload).not.toBe(b.payload)
      a.changedAt.setUTCFullYear(2030)
      a.payload.buffer[0] = 9
      expect(b.changedAt.toISOString()).toBe("2026-01-02T00:00:00.000Z")
      expect(b.payload.buffer[0]).toBe(1)
    } finally {
      spy.mockRestore()
    }
  })

  it("keeps optional nullable absence distinct from null and rejects object filters", async () => {
    const address = { postalCode: api.string("postal_code") }
    const definition = api.collection("address_optional", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      shipping: api.object("shipping_address", address).nullable().optional(),
      billing: api.object(address),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const absentId = await db.insertOne({
      customerId: "absent",
      amount: 1,
      billing: { postalCode: "A" },
    })
    const nullId = await db.insertOne({
      customerId: "null",
      amount: 2,
      billing: { postalCode: "B" },
      shipping: null,
    })
    expect(
      await first.collection("address_optional").findOne({ _id: absentId }),
    ).not.toHaveProperty("shipping_address")
    expect(await db.findOne({ id: absentId })).not.toHaveProperty("shipping")
    expect(await db.findOne({ id: nullId })).toHaveProperty("shipping", null)
    await expect(db.findOne({ billing: { postalCode: "A" } })).rejects.toMatchObject({
      reason: "unsupportedFilter",
      phase: "input",
    })
  })

  it("rejects an invalid factory result before any write with default phase", async () => {
    const definition = api.collection("bad_default", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]).default(() => "pending"),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const before = commands.length
    const error = await validationError(db.insertOne({ customerId: "invalid-default", amount: 4 }))
    expect(error.phase).toBe("default")
    expect(error.path).toBe("status")
    expect(
      commands.slice(before).filter((command) => command.commandName === "insert"),
    ).toHaveLength(0)
  })

  it("reports undeclared nested factory output in the default phase", async () => {
    const definition = api.collection("extra_default", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      billing: api
        .object({ postalCode: api.string("postal_code") })
        .default(() => ({ postalCode: "A", extra: "secret" })),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      const error = await validationError(db.insertOne({ customerId: "bad-default", amount: 1 }))
      expect(error).toMatchObject({
        phase: "default",
        path: "billing.extra",
        reason: "unknownField",
      })
      expect(insertSpy).not.toHaveBeenCalled()
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("reports mapped paths for nested default accessors and hidden symbol keys", async () => {
    const accessor = Object.defineProperty({}, "postalCode", {
      enumerable: true,
      get() {
        return "x"
      },
    })
    const symbolValue = { postalCode: "x", [Symbol("hidden")]: true }
    for (const [value, reason] of [
      [accessor, "invalidInput"],
      [symbolValue, "unsupportedKey"],
    ]) {
      const definition = api.collection(`bad_nested_default_${reason}`, {
        id: api.objectId("_id"),
        customerId: api.string(),
        amount: api.number(),
        billing: api
          .object("billing_address", { postalCode: api.string("postal_code") })
          .default(() => value),
      })
      const db = api.mongoshape(first, { schema: { shop: definition } }).shop
      await expect(db.insertOne({ customerId: "bad", amount: 1 })).rejects.toMatchObject({
        phase: "default",
        path: reason === "invalidInput" ? "billing.postalCode" : "billing",
        reason,
        storedPath: reason === "invalidInput" ? "billing_address.postal_code" : "billing_address",
      })
    }
  })

  it("runs factories once per omission and prepares independent mutable address values", async () => {
    let runs = 0
    const definition = api.collection("fresh_defaults", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      shipping: api.object({ postalCode: api.string("postal_code") }).default(() => {
        runs++
        return { postalCode: `P${runs}` }
      }),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const one = await db.insertOne({ customerId: "one", amount: 1 })
    const two = await db.insertOne({ customerId: "two", amount: 2 })
    expect(runs).toBe(2)
    const firstAddress = (await db.findOne({ id: one })).shipping
    const secondAddress = (await db.findOne({ id: two })).shipping
    expect(firstAddress).toEqual({ postalCode: "P1" })
    expect(secondAddress).toEqual({ postalCode: "P2" })
    firstAddress.postalCode = "mutated"
    expect((await db.findOne({ id: two })).shipping.postalCode).toBe("P2")
  })

  it("runs child factories once only for supplied or defaulted parents and preflights later input", async () => {
    let childRuns = 0
    let parentRuns = 0
    let statusRuns = 0
    const address = {
      postalCode: api.string().default(() => {
        childRuns++
        return `C${childRuns}`
      }),
    }
    const definition = api.collection("nested_factory_counts", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]).default(() => {
        statusRuns++
        return "open"
      }),
      shipping: api.object(address).nullable().optional(),
      defaulted: api.object(address).default(() => {
        parentRuns++
        return {}
      }),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      const before = await db.insertOne({
        customerId: "before",
        amount: 1,
        shipping: {},
        defaulted: {},
      })
      const after = await db.insertOne({ customerId: "after", amount: 2, shipping: null })
      expect(childRuns).toBe(3)
      expect(parentRuns).toBe(1)
      expect(statusRuns).toBe(2)
      expect((await db.findOne({ id: before })).shipping.postalCode).toBe("C1")
      expect((await db.findOne({ id: before })).defaulted.postalCode).toBe("C2")
      expect((await db.findOne({ id: after })).shipping).toBeNull()
      expect((await db.findOne({ id: after })).defaulted.postalCode).toBe("C3")
      expect([childRuns, parentRuns, statusRuns]).toEqual([3, 1, 2])
      const priorRuns = [childRuns, parentRuns, statusRuns]
      await expect(
        db.insertOne({ customerId: "invalid-late", amount: "bad", shipping: {}, defaulted: {} }),
      ).rejects.toBeInstanceOf(api.MongoShapeValidationError)
      expect([childRuns, parentRuns, statusRuns]).toEqual(priorRuns)
      expect(insertSpy).toHaveBeenCalledTimes(2)
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("clones mutable Date and BSON defaults before each driver call", async () => {
    const sourceDate = new Date("2026-01-02T00:00:00Z")
    const sourceBinary = new api.Binary(Buffer.from([1, 2, 3]))
    const definition = api.collection("mutable_defaults", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      occurredAt: api.date().default(sourceDate),
      payload: api.binary().default(sourceBinary),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      await db.insertOne({ customerId: "one", amount: 1 })
      await db.insertOne({ customerId: "two", amount: 2 })
      const firstDoc = insertSpy.mock.calls[0][0]
      const secondDoc = insertSpy.mock.calls[1][0]
      expect(firstDoc.occurredAt).not.toBe(secondDoc.occurredAt)
      expect(firstDoc.payload).not.toBe(secondDoc.payload)
      firstDoc.occurredAt.setUTCFullYear(2030)
      firstDoc.payload.buffer[0] = 9
      expect(secondDoc.occurredAt.toISOString()).toBe("2026-01-02T00:00:00.000Z")
      expect(secondDoc.payload.buffer[0]).toBe(1)
      expect(sourceDate.toISOString()).toBe("2026-01-02T00:00:00.000Z")
      expect(sourceBinary.buffer[0]).toBe(1)
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("copies only Binary bytes through position and rejects invalid factories before writes", async () => {
    const binary = new api.Binary()
    binary.put(7)
    expect(binary.buffer.length).toBeGreaterThan(binary.position)
    for (const [factory, actual] of [
      [async () => "open", "async factory"],
      [(value) => value, "factory with required arguments"],
    ]) {
      const definition = api.collection(`invalid_factory_${actual.replaceAll(" ", "_")}`, {
        id: api.objectId("_id"),
        customerId: api.string(),
        amount: api.number(),
        status: api.string().default(factory),
      })
      const db = api.mongoshape(first, { schema: { shop: definition } }).shop
      const spy = vi.spyOn(api.Collection.prototype, "insertOne")
      try {
        await expect(db.insertOne({ customerId: "bad", amount: 1 })).rejects.toMatchObject({
          phase: "default",
          reason: "invalidDefault",
          actual,
        })
        expect(spy).not.toHaveBeenCalled()
      } finally {
        spy.mockRestore()
      }
    }
    const definition = api.collection("binary_position_default", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      payload: api.binary().default(binary),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const spy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      await db.insertOne({ customerId: "binary", amount: 1 })
      const payload = spy.mock.calls[0][0].payload
      expect(payload.position).toBe(1)
      expect([...payload.value()]).toEqual([7])
    } finally {
      spy.mockRestore()
    }
  })

  it("reports mapped nested result paths and omits undeclared stored keys", async () => {
    const address = { postalCode: api.string("postal_code") }
    const definition = api.collection("address_result", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      billing: api.object(address),
    })
    const db = api.mongoshape(first, { schema: { shop: definition } }).shop
    const validId = new api.ObjectId()
    const invalidId = new api.ObjectId()
    await first.collection("address_result").insertMany([
      {
        _id: validId,
        customerId: "legacy-extra",
        customer_id: "good",
        amount: 4,
        billing: { postal_code: "A", stray: 1 },
        stray: true,
      },
      { _id: invalidId, customer_id: "bad", amount: 5, billing: { postal_code: 9 } },
    ])
    expect(await db.findOne({ id: validId })).toStrictEqual({
      id: validId,
      customerId: "good",
      amount: 4,
      billing: { postalCode: "A" },
    })
    const error = await validationError(db.findOne({ id: invalidId }))
    expect(error.path).toBe("billing.postalCode")
    expect(error.storedPath).toBe("billing.postal_code")
    expect(await first.collection("address_result").findOne({ _id: validId })).toHaveProperty(
      "billing.stray",
      1,
    )
    expect(await first.collection("address_result").findOne({ _id: validId })).toHaveProperty(
      "stray",
      true,
    )
  })

  it("preserves a supplied ID, requires ordinary ObjectId fields and validates before a driver call", async () => {
    const scalar = api.collection("scalar_ids", {
      id: api.objectId("_id"),
      reference: api.objectId("reference_id"),
      label: api.string(),
    })
    const bound = api.mongoshape(first, { schema: { scalar } }).scalar
    const suppliedId = new api.ObjectId()
    const reference = new api.ObjectId()
    const inserted = await bound.insertOne({ id: suppliedId, reference, label: "ok" })
    expect(inserted).toBe(suppliedId)
    const before = commands.filter((event) => event.commandName === "insert").length
    const err = await validationError(bound.insertOne({ reference: "bad", label: "bad" }))
    expect(err).toMatchObject({
      operation: "insertOne",
      phase: "input",
      path: "reference",
      expected: "objectId",
      actual: "string",
    })
    expect(commands.filter((event) => event.commandName === "insert")).toHaveLength(before)
  })

  it("generates distinct IDs without mutating frozen input and accepts an unmapped root spelling", async () => {
    const scalar = api.collection("scalar_unmapped_root", {
      _id: api.objectId(),
      label: api.string(),
    })
    const bound = api.mongoshape(first, { schema: { scalar } }).scalar
    const inputA = Object.freeze({ label: "a" })
    const inputB = Object.freeze({ label: "b" })
    const [a, b] = await Promise.all([bound.insertOne(inputA), bound.insertOne(inputB)])
    expect(a).toBeInstanceOf(api.ObjectId)
    expect(b).toBeInstanceOf(api.ObjectId)
    expect(a.equals(b)).toBe(false)
    expect(inputA).toStrictEqual({ label: "a" })
    expect(inputB).toStrictEqual({ label: "b" })
    expect(await bound.findOne({ _id: a })).toStrictEqual({ _id: a, label: "a" })
    const imported = new api.ObjectId()
    expect(await bound.insertOne({ _id: imported, label: "imported" })).toBe(imported)
    expect(await bound.findOne({ _id: imported })).toStrictEqual({
      _id: imported,
      label: "imported",
    })
  })

  it("does not call the driver for hidden keys, invalid scalar values or unsupported options", async () => {
    const scalar = api.collection("scalar_invalid_inputs", {
      id: api.objectId("_id"),
      label: api.string(),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]),
      token: api.uuid(),
    })
    const bound = api.mongoshape(first, { schema: { scalar } }).scalar
    const spy = vi.spyOn(api.Collection.prototype, "insertOne")
    const hidden = { label: "x", amount: 1, status: "open", token: new api.UUID() }
    Object.defineProperty(hidden, "hidden", { value: true, enumerable: false })
    const symbol = Symbol("hidden")
    const cases = [
      { label: "x", amount: "1", status: "open", token: new api.UUID() },
      { label: "x", amount: 1, status: "pending", token: new api.UUID() },
      { label: "x", amount: 1, status: "open", token: new api.Binary() },
      { label: "x", amount: 1, status: "open", token: new api.UUID(), id: undefined },
      hidden,
      Object.assign(
        { label: "x", amount: 1, status: "open", token: new api.UUID() },
        { [symbol]: true },
      ),
    ]
    try {
      for (const input of cases)
        await expect(bound.insertOne(input)).rejects.toBeInstanceOf(api.MongoShapeValidationError)
      await expect(
        bound.insertOne(
          { label: "x", amount: 1, status: "open", token: new api.UUID() },
          { projection: {} },
        ),
      ).rejects.toBeInstanceOf(api.MongoShapeValidationError)
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  it("maps two application names to distinct stored scalar fields exactly once", async () => {
    const mapped = api.collection("mapped_scalar", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      customer_id: api.string("legacy_id"),
    })
    const bound = api.mongoshape(first, { schema: { mapped } }).mapped
    const customer = "current-value",
      legacy = "legacy-value"
    const id = await bound.insertOne({ customerId: customer, customer_id: legacy })
    expect(await bound.findOne({ id })).toStrictEqual({
      id,
      customerId: customer,
      customer_id: legacy,
    })
    expect(await first.collection("mapped_scalar").findOne({ _id: id })).toStrictEqual({
      _id: id,
      customer_id: customer,
      legacy_id: legacy,
    })
  })

  it("forwards insert sessions and rejects unsupported insert arguments before driver calls", async () => {
    const bound = bind(first)
    const session = client.startSession()
    try {
      const driverInsert = api.Collection.prototype.insertOne
      const identitySpy = vi
        .spyOn(api.Collection.prototype, "insertOne")
        .mockImplementation(function (document, options) {
          expect(options.session).toBe(session)
          return driverInsert.call(this, document, options)
        })
      await bound.insertOne({ customerId: "session-customer", amount: 1 }, { session })
      identitySpy.mockRestore()
      const event = commands.findLast((item) => item.commandName === "insert")
      expect(event.command.lsid).toEqual(session.id)
      const before = commands.filter((item) => item.commandName === "insert").length
      await expect(
        bound.insertOne({ customerId: "x", amount: 1 }, { session, projection: {} }),
      ).rejects.toMatchObject({ phase: "input", path: "projection" })
      await expect(
        bound.insertOne({ customerId: "x", amount: 1 }, { session: {} }),
      ).rejects.toMatchObject({ phase: "input", path: "session" })
      await expect(
        bound.insertOne({ customerId: "x", amount: 1 }, {}, "extra"),
      ).rejects.toMatchObject({ phase: "input", path: "arguments" })
      await expect(
        bound.insertOne({ customerId: "x", amount: 1, hidden: true }),
      ).rejects.toMatchObject({ operation: "insertOne", phase: "input", path: "hidden" })
      await expect(bound.insertOne({ customerId: "x" })).rejects.toMatchObject({
        operation: "insertOne",
        phase: "input",
        path: "amount",
        reason: "missingField",
      })
      expect(commands.filter((item) => item.commandName === "insert")).toHaveLength(before)
    } finally {
      await session.endSession()
    }
  })

  it("rejects inherited unacknowledged writes and controlled unacknowledged results", async () => {
    let defaultRuns = 0
    const guardedDefinition = api.collection("guarded_defaults", {
      id: api.objectId("_id"),
      customerId: api.string(),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]).default(() => {
        defaultRuns++
        return "open"
      }),
    })
    const unackClient = new api.MongoClient(process.env.MONGODB_URI, { writeConcern: { w: 0 } })
    await unackClient.connect()
    const unackDb = unackClient.db(first.databaseName)
    const unack = api.mongoshape(unackDb, { schema: { shopOrders: orders } }).shopOrders
    const unackDefaults = api.mongoshape(unackDb, {
      schema: { guarded: guardedDefinition },
    }).guarded
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne")
    try {
      const error = await validationError(unack.insertOne({ customerId: "never", amount: 2 }))
      expect(error).toMatchObject({ operation: "insertOne", phase: "input", path: "writeConcern" })
      expect(insertSpy).not.toHaveBeenCalled()
      await expect(
        unackDefaults.insertOne({ customerId: "never", amount: 2 }),
      ).rejects.toMatchObject({ phase: "input", path: "writeConcern" })
      expect(defaultRuns).toBe(0)
      expect(await unack.findOne({ id: new api.ObjectId() })).toBeNull()
      const acknowledgedDb = unackClient.db(first.databaseName, { writeConcern: { w: 1 } })
      const acknowledged = api.mongoshape(acknowledgedDb, {
        schema: { shopOrders: orders },
      }).shopOrders
      const acknowledgedId = await acknowledged.insertOne({ customerId: "acknowledged", amount: 3 })
      expect(await acknowledged.findOne({ id: acknowledgedId })).toMatchObject({
        customerId: "acknowledged",
        amount: 3,
      })
      const transactionSession = unackClient.startSession()
      try {
        transactionSession.startTransaction({ writeConcern: { w: "majority" } })
        const transactionId = await unack.insertOne(
          { customerId: "transaction-ack", amount: 4 },
          { session: transactionSession },
        )
        await transactionSession.commitTransaction()
        expect(await acknowledged.findOne({ id: transactionId })).toMatchObject({
          customerId: "transaction-ack",
          amount: 4,
        })
      } finally {
        await transactionSession.endSession()
      }
    } finally {
      insertSpy.mockRestore()
      await unackClient.close()
    }
    const resultSpy = vi
      .spyOn(api.Collection.prototype, "insertOne")
      .mockResolvedValueOnce({ acknowledged: false })
    try {
      const controlled = await validationError(
        bind(first).insertOne({ customerId: "never", amount: 2 }),
      )
      expect(controlled).toMatchObject({
        operation: "insertOne",
        phase: "result",
        reason: "unacknowledged",
      })
    } finally {
      resultSpy.mockRestore()
    }
  })

  it("propagates original insert driver errors unchanged", async () => {
    const failure = new Error("driver insert failed")
    const insertSpy = vi.spyOn(api.Collection.prototype, "insertOne").mockRejectedValueOnce(failure)
    try {
      await expect(bind(first).insertOne({ customerId: "c", amount: 1 })).rejects.toBe(failure)
    } finally {
      insertSpy.mockRestore()
    }
  })

  it("keeps useBigInt64 driver decoding intact and rejects Long as a number field", async () => {
    const bigClient = new api.MongoClient(process.env.MONGODB_URI, { useBigInt64: true })
    await bigClient.connect()
    try {
      const bigDb = bigClient.db(first.databaseName)
      const bigId = new api.ObjectId()
      await bigDb
        .collection("orders")
        .insertOne({ _id: bigId, customer_id: "bigint", amount: api.Long.fromString("45") })
      const direct = await bigDb.collection("orders").findOne({ _id: bigId })
      expect(direct.amount).toBe(45n)
      const typed = api.mongoshape(bigDb, { schema: { shopOrders: orders } }).shopOrders
      expect((await typed.findOne({ id: bigId })).amount).toBe(45)
      expect((await bigDb.collection("orders").findOne({ _id: bigId })).amount).toBe(45n)
      const unsafeId = new api.ObjectId()
      await bigDb.collection("orders").insertOne({
        _id: unsafeId,
        customer_id: "unsafe",
        amount: api.Long.fromString("9007199254740993"),
      })
      const unsafe = await validationError(typed.findOne({ id: unsafeId }))
      expect(unsafe).toMatchObject({
        phase: "result",
        path: "amount",
        expected: "number",
        actual: "Long",
      })
    } finally {
      await bigClient.close()
    }
  })

  it("isolates database bindings and returns null for a missing order", async () => {
    const a = bind(first)
    const b = bind(second)
    expect(await a.findOne({ id: new api.ObjectId() })).toBeNull()
    expect(await a.findOne({ id })).toStrictEqual({ id, customerId: "c1", amount: 65 })
    const other = { id, customerId: "other-db", amount: 90 }
    expect(await b.findOne({ id })).toStrictEqual(other)
    expect(await b.findOne({})).toStrictEqual(other)
    expect(await first.collection("orders").findOne({ _id: id })).toStrictEqual({
      _id: id,
      customer_id: "c1",
      amount: 65,
      unmodeled: "keep me",
    })
  })

  it("supports an unmapped _id and an own field named __proto__", async () => {
    const special = api.collection("special", {
      _id: api.objectId(),
      ["__proto__"]: api.string("proto_value"),
    })
    await first.collection("special").insertOne({ _id: id, proto_value: "safe" })
    const db = api.mongoshape(first, { schema: { special } })
    const row = await db.special.findOne({ _id: id })
    expect(row).toStrictEqual({ _id: id, ["__proto__"]: "safe" })
    expect(Object.hasOwn(row, "__proto__")).toBe(true)
  })

  it.each([
    ["missing filter", [], "filter", "undefined"],
    ["null ID", [{ id: null }], "id", "null"],
    ["unknown operator", [{ $where: "this.amount > 0" }], "$where", "string"],
    ["inherited key", [{ constructor: true }], "constructor", "boolean"],
    ["unsupported option", [{}, { projection: 7 }], "projection", "number"],
    ["invalid session", [{}, { session: {} }], "session", "object"],
    ["explicit undefined", [{}, { session: undefined }], "session", "undefined"],
    ["extra argument", [{}, {}, "extra"], "arguments", "string"],
  ])("rejects %s before calling the driver", async (_, args, path, actual) => {
    const error = await validationError(bind(first).findOne(...args))
    expect(error).toMatchObject({ operation: "findOne", phase: "input", path, actual })
    expect(findOne).not.toHaveBeenCalled()
  })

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
    const sortRows = (rows) =>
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

    const projection = { key: 0, customerName: 1 }
    const customerQuery = bound.find({}, { projection })
    projection.customerName = 0
    projection.amount = 1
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
    ).command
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
      .at(-1).command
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
      shipping: api
        .object("shipping_address", { postalCode: api.string("postal_code") })
        .nullable(),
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
    const selectAtRuntime = (field) =>
      field === "customerName" ? { key: 0, customerName: 1 } : { key: 0, amount: 1 }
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
        .at(-1).command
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
      bound
        .find({ key: completeId }, { projection: { key: 0, "shipping.postalCode": 1 } })
        .toArray(),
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

    const excludedAmount = await bound
      .find({ key }, { projection: { key: 1, amount: 0 } })
      .toArray()
    expect(excludedAmount).toStrictEqual([{ key, id: "ordinary-id", label: "keep" }])
    expect(await bound.findOne({ key }, { projection: { key: 1, amount: 0 } })).toStrictEqual({
      key,
      id: "ordinary-id",
      label: "keep",
    })
    expect(await bound.find({ key }, { projection: { key: 1 } }).toArray()).toStrictEqual([{ key }])
    expect(await bound.findOne({ key }, { projection: { key: 1 } })).toStrictEqual({ key })

    const selectedOrdinaryId = await bound
      .find({ key }, { projection: { key: 0, id: 1 } })
      .toArray()
    expect(selectedOrdinaryId).toStrictEqual([{ id: "ordinary-id" }])
    expect(await bound.findOne({ key }, { projection: { key: 0, id: 1 } })).toStrictEqual({
      id: "ordinary-id",
    })

    const excludedOrdinaryId = await bound
      .find({ key }, { projection: { key: 1, id: 0 } })
      .toArray()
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
    const sortRows = (rows) =>
      rows.toSorted((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))
    const stableRows = (rows) =>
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
    const findSpy = vi.spyOn(api.Collection.prototype, "find").mockReturnValue({ next, close })
    const selectAtRuntime = (field) =>
      field === "customerName" ? { id: 0, customerName: 1 } : { id: 0, amount: 1 }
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
    expect(findSpy.mock.calls[0][1].projection).toEqual({ _id: 0, customer_name: 1 })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it("rejects malformed, mixed, and overlapping projections before any driver call", async () => {
    const definition = api.collection("invalid_projection_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      shipping: api
        .object("shipping_address", { postalCode: api.string("postal_code") })
        .optional(),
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
      expect(() => bound.find({}, { projection })).toThrow(api.MongoShapeValidationError)
      await expect(bound.findOne({}, { projection })).rejects.toBeInstanceOf(
        api.MongoShapeValidationError,
      )
    }
    const mappedBadFlag = await validationError(
      bound.findOne({}, { projection: { customerId: 2 } }),
    )
    expect(mappedBadFlag).toMatchObject({
      path: "projection.customerId",
      reason: "invalidProjection",
      actual: "number",
      storedPath: "customer_id",
    })
    const unknownProjection = await validationError(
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

  it("reports the first bad input and includes only known, distinct stored paths", async () => {
    const bound = bind(first)
    const error = await validationError(bound.findOne({ id: "private-id", amount: "bad" }))
    expect(error).toMatchObject({
      operation: "findOne",
      phase: "input",
      path: "id",
      storedPath: "_id",
      reason: "typeMismatch",
      expected: "objectId",
      actual: "string",
    })
    expect(error.message).not.toContain("private-id")
    for (const key of ["_id", "typo"]) {
      const unknown = await validationError(bound.findOne({ id, [key]: id }))
      expect(unknown).toMatchObject({ phase: "input", path: key, reason: "unknownField" })
      expect(unknown).not.toHaveProperty("storedPath")
    }
    expect(findOne).not.toHaveBeenCalled()
  })

  it("rejects a string amount without exposing or changing the stored value", async () => {
    const error = await validationError(bind(first).findOne({ customerId: "c2" }))
    expect(error).toMatchObject({
      operation: "findOne",
      phase: "result",
      path: "amount",
      reason: "typeMismatch",
      expected: "number",
      actual: "string",
    })
    expect(error).not.toHaveProperty("storedPath")
    expect(error.message).not.toContain("private-value")
    expect(JSON.stringify(error)).not.toContain("private-value")
    const stored = await first.collection("orders").findOne({ _id: malformedId })
    expect(stored.amount).toBe("private-value")
  })

  it("requires the mapped stored field even if the application spelling exists", async () => {
    const error = await validationError(bind(first).findOne({ id: missingFieldId }))
    expect(error).toMatchObject({
      phase: "result",
      path: "customerId",
      storedPath: "customer_id",
      reason: "missingField",
      expected: "string",
      actual: "missing",
    })
  })

  const makePartialUpdateFixture = async (name) => {
    let defaultCalls = 0
    const definition = api.collection(name, {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      decimalAmount: api.decimal128(),
      nullableAmount: api.number().nullable(),
      optionalAmount: api.number().optional(),
      status: api.oneOf(["open", "paid"]),
      note: api
        .string()
        .optional()
        .default(() => {
          defaultCalls++
          return "new"
        }),
      shipping: api.object({
        postalCode: api.string("postal_code"),
        revision: api.number(),
        label: api.string().optional(),
      }),
      maybeShipping: api.object({ label: api.string() }).nullable(),
      optionalShipping: api.object({ label: api.string() }).optional(),
      tags: api.array(api.string()),
      addresses: api.array(api.object({ postalCode: api.string("postal_code") })),
      nullableNote: api.string().nullable(),
    })
    const native = first.collection(name)
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    await native.insertMany(
      ids.map((_id, index) => ({
        _id,
        customer_id: `c${index}`,
        amount: 10 + index,
        decimalAmount: api.Decimal128.fromString("1.0"),
        nullableAmount: 2,
        optionalAmount: 3,
        status: index === 0 ? "paid" : "open",
        note: "preserve",
        shipping: { postal_code: "10558", revision: 0, label: "remove", extra: "keep" },
        maybeShipping: null,
        tags: ["old"],
        addresses: [{ postal_code: "10558" }],
        nullableNote: "keep",
        untouched: "keep",
      })),
    )
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    return { bound, defaultCalls: () => defaultCalls, ids, native }
  }

  it("returns update counts for matching, already changed and missing documents", async () => {
    const { bound, ids } = await makePartialUpdateFixture("partial_update_counts")

    expect(await bound.updateOne({ customerId: "c1" }, { $set: { status: "paid" } })).toStrictEqual(
      {
        matchedCount: 1,
        modifiedCount: 1,
      },
    )
    expect(await bound.updateOne({ id: ids[0] }, { $set: { status: "paid" } })).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 0,
    })
    expect(
      await bound.updateOne({ id: new api.ObjectId() }, { $set: { status: "paid" } }),
    ).toStrictEqual({ matchedCount: 0, modifiedCount: 0 })
    expect(
      await bound.updateMany({}, { $set: { status: "paid" }, $inc: { amount: 1 } }),
    ).toStrictEqual({ matchedCount: 3, modifiedCount: 3 })
  })

  it("maps nested changes and replaces complete embedded and array values", async () => {
    const { bound, defaultCalls, ids, native } = await makePartialUpdateFixture(
      "partial_update_mapped_values",
    )
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")

    expect(
      await bound.updateOne({ id: ids[1] }, { $set: { "shipping.postalCode": "10001" } }),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(
      await bound.updateOne(
        { id: ids[1] },
        { $inc: { "shipping.revision": 1 }, $unset: { "shipping.label": 1 } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(
      await bound.updateOne(
        { id: ids[1] },
        {
          $set: {
            shipping: { postalCode: "10002", revision: 4 },
            tags: ["new", "sale"],
            addresses: [{ postalCode: "10001" }, { postalCode: "10002" }],
            nullableNote: null,
          },
        },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(await bound.updateOne({ id: ids[1] }, { $unset: { note: 1 } })).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 1,
    })

    const saved = await native.findOne({ _id: ids[1] })
    expect(saved).toMatchObject({
      _id: ids[1],
      customer_id: "c1",
      amount: 11,
      status: "open",
      shipping: { postal_code: "10002", revision: 4 },
      tags: ["new", "sale"],
      addresses: [{ postal_code: "10001" }, { postal_code: "10002" }],
      nullableNote: null,
      untouched: "keep",
    })
    expect(saved).not.toHaveProperty("note")
    expect(updateOneSpy).toHaveBeenCalledTimes(4)
    expect(updateManySpy).not.toHaveBeenCalled()
    expect(defaultCalls()).toBe(0)
  })

  it("pushes one scalar through mapped array paths without reading documents", async () => {
    let defaultCalls = 0
    const definition = api.collection("partial_update_push", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number(),
      tags: api.array(api.oneOf(["open", "paid", "expedite"]).nullable()),
      shipping: api
        .object("shipping_address", { labels: api.array("label_list", api.string()) })
        .nullable()
        .optional(),
      note: api
        .string()
        .optional()
        .default(() => {
          defaultCalls++
          return "default"
        }),
    })
    const native = first.collection("partial_update_push")
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    await native.insertMany([
      {
        _id: ids[0],
        status: "paid",
        amount: 1,
        tags: ["paid"],
        shipping_address: { label_list: [] },
      },
      {
        _id: ids[1],
        status: "paid",
        amount: 2,
        tags: ["open"],
        shipping_address: { label_list: [] },
      },
      {
        _id: ids[2],
        status: "open",
        amount: 3,
        tags: ["open"],
        shipping_address: { label_list: [] },
      },
    ])
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")
    const findOneSpy = vi.spyOn(api.Collection.prototype, "findOne")
    const findSpy = vi.spyOn(api.Collection.prototype, "find")

    expect(await bound.updateOne({ id: ids[0] }, { $push: { tags: "paid" } })).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 1,
    })
    expect(await bound.updateMany({ status: "paid" }, { $push: { tags: "paid" } })).toStrictEqual({
      matchedCount: 2,
      modifiedCount: 2,
    })
    expect(await bound.updateOne({ id: ids[1] }, { $push: { tags: null } })).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 1,
    })
    expect(
      await bound.updateOne({ id: ids[0] }, { $push: { tags: "paid" }, $inc: { amount: 1 } }),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(
      await bound.updateOne(
        { shipping: { $hasValue: true }, id: ids[0] },
        { $push: { "shipping.labels": "fragile" } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(
      await bound.updateOne({ id: new api.ObjectId() }, { $push: { tags: "paid" } }),
    ).toStrictEqual({
      matchedCount: 0,
      modifiedCount: 0,
    })
    expect(updateOneSpy.mock.calls[3][1]).toMatchObject({
      $push: { "shipping_address.label_list": "fragile" },
    })
    expect(updateOneSpy).toHaveBeenCalledTimes(5)
    expect(updateManySpy).toHaveBeenCalledTimes(1)
    expect(findOneSpy).not.toHaveBeenCalled()
    expect(findSpy).not.toHaveBeenCalled()
    expect(defaultCalls).toBe(0)
    for (const filter of [
      { id: ids[0] },
      { id: ids[0], shipping: { $exists: true } },
      { $or: [{ id: ids[0], shipping: { $hasValue: true } }, { id: ids[1] }] },
    ])
      await expect(
        bound.updateOne(filter, { $push: { "shipping.labels": "fragile" } }),
      ).rejects.toMatchObject({ path: "shipping.labels", reason: "unsafeNestedUpdate" })
    findOneSpy.mockClear()
    findSpy.mockClear()
    expect(await native.findOne({ _id: ids[0] })).toMatchObject({
      tags: ["paid", "paid", "paid", "paid"],
      amount: 2,
      shipping_address: { label_list: ["fragile"] },
    })
    expect(await native.findOne({ _id: ids[1] })).toMatchObject({ tags: ["open", "paid", null] })
    expect(await native.findOne({ _id: ids[2] })).toMatchObject({ tags: ["open"] })
    const legacyIds = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    await native.insertMany([
      { _id: legacyIds[0], status: "open", shipping_address: { label_list: [] } },
      { _id: legacyIds[1], status: "open", tags: null, shipping_address: { label_list: [] } },
      { _id: legacyIds[2], status: "open", tags: "open", shipping_address: { label_list: [] } },
    ])
    expect(await bound.updateOne({ id: legacyIds[0] }, { $push: { tags: "paid" } })).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 1,
    })
    expect(await native.findOne({ _id: legacyIds[0] })).toMatchObject({ tags: ["paid"] })
    await expect(
      bound.updateOne({ id: legacyIds[1] }, { $push: { tags: "paid" } }),
    ).rejects.toBeInstanceOf(Error)
    await expect(
      bound.updateOne({ id: legacyIds[2] }, { $push: { tags: "paid" } }),
    ).rejects.toBeInstanceOf(Error)
  })

  it("rejects invalid push targets and operands before driver work", async () => {
    const { bound } = await makePartialUpdateFixture("partial_update_push_invalid")
    const choiceDefinition = api.collection("partial_update_push_choices", {
      id: api.objectId("_id"),
      tags: api.array(api.oneOf(["open", "paid"])),
    })
    const choiceNative = first.collection("partial_update_push_choices")
    const choiceId = new api.ObjectId()
    await choiceNative.insertOne({ _id: choiceId, tags: ["open"] })
    const choiceBound = api.mongoshape(first, { schema: { orders: choiceDefinition } }).orders
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")
    for (const [filter, update] of [
      [{ amount: 10 }, { $push: { amount: 1 } }],
      [{ amount: 10 }, { $push: { tags: 1 } }],
      [{ amount: 10 }, { $push: { tags: { $each: ["paid"] } } }],
      [{ amount: 10 }, { $push: { tags: "paid" }, $set: { tags: ["paid"] } }],
      [{ amount: 10 }, { $push: {} }],
    ]) {
      await expect(bound.updateOne(filter, update)).rejects.toBeInstanceOf(
        api.MongoShapeValidationError,
      )
    }
    await expect(
      choiceBound.updateOne({ id: choiceId }, { $push: { tags: "other" } }),
    ).rejects.toBeInstanceOf(api.MongoShapeValidationError)
    const hiddenTarget = { tags: "paid" }
    Object.defineProperty(hiddenTarget, "hidden", { enumerable: false, value: "extra" })
    await expect(bound.updateMany({}, { $push: hiddenTarget })).rejects.toBeInstanceOf(
      api.MongoShapeValidationError,
    )
    expect(updateOneSpy).not.toHaveBeenCalled()
    expect(updateManySpy).not.toHaveBeenCalled()
  })

  it("adds one scalar per array value through mapped paths without reading documents", async () => {
    let defaultCalls = 0
    const definition = api.collection("partial_update_add_to_set", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number(),
      tags: api.array(api.oneOf(["open", "paid", "expedite"]).nullable()),
      dates: api.array(api.date()),
      refs: api.array(api.objectId()),
      shipping: api
        .object("shipping_address", { labels: api.array("label_list", api.string()) })
        .nullable()
        .optional(),
      note: api
        .string()
        .optional()
        .default(() => {
          defaultCalls++
          return "default"
        }),
    })
    const native = first.collection("partial_update_add_to_set")
    const nativeReference = first.collection("partial_update_add_to_set_reference")
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    const referenceIds = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    const date = new Date("2026-01-02T03:04:05.000Z")
    const ref = new api.ObjectId()
    await native.insertMany([
      {
        _id: ids[0],
        status: "paid",
        amount: 1,
        tags: ["paid", "paid"],
        dates: [],
        refs: [],
        shipping_address: { label_list: [] },
      },
      {
        _id: ids[1],
        status: "paid",
        amount: 2,
        tags: ["open"],
        dates: [],
        refs: [],
        shipping_address: { label_list: [] },
      },
      {
        _id: ids[2],
        status: "open",
        amount: 3,
        tags: ["open"],
        dates: [],
        refs: [],
        shipping_address: { label_list: [] },
      },
    ])
    await nativeReference.insertMany([
      { _id: referenceIds[0], status: "paid", amount: 1, tags: ["paid", "paid"] },
      { _id: referenceIds[1], status: "paid", amount: 2, tags: ["open"] },
      { _id: referenceIds[2], status: "open", amount: 3, tags: ["open"] },
    ])
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")
    const findOneSpy = vi.spyOn(api.Collection.prototype, "findOne")
    const findSpy = vi.spyOn(api.Collection.prototype, "find")
    const session = client.startSession()
    try {
      expect(
        await bound.updateOne({ id: ids[0] }, { $addToSet: { tags: "paid" } }, { session }),
      ).toStrictEqual({ matchedCount: 1, modifiedCount: 0 })
      expect(
        await bound.updateOne({ id: ids[0] }, { $addToSet: { tags: "expedite" } }),
      ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
      expect(
        await bound.updateOne({ id: ids[0] }, { $addToSet: { tags: "expedite" } }),
      ).toStrictEqual({ matchedCount: 1, modifiedCount: 0 })
      expect(
        await bound.updateMany(
          { status: "paid" },
          { $addToSet: { tags: "paid" }, $inc: { amount: 1 } },
        ),
      ).toStrictEqual({ matchedCount: 2, modifiedCount: 2 })
      expect(await bound.updateOne({ id: ids[1] }, { $addToSet: { tags: null } })).toStrictEqual({
        matchedCount: 1,
        modifiedCount: 1,
      })
      expect(
        await bound.updateOne({ id: ids[1] }, { $addToSet: { dates: date, refs: ref } }),
      ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
      expect(
        await bound.updateOne(
          { shipping: { $hasValue: true }, id: ids[0] },
          { $addToSet: { "shipping.labels": "fragile" } },
        ),
      ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
      expect(updateOneSpy.mock.calls[5][1]).toMatchObject({
        $addToSet: { "shipping_address.label_list": "fragile" },
      })
      expect(updateOneSpy.mock.calls[0][2]?.session).toBe(session)
      expect(updateManySpy).toHaveBeenCalledTimes(1)
      expect(findOneSpy).not.toHaveBeenCalled()
      expect(findSpy).not.toHaveBeenCalled()
      expect(defaultCalls).toBe(0)
      expect(
        await nativeReference.updateMany(
          { status: "paid" },
          { $addToSet: { tags: "paid" }, $inc: { amount: 1 } },
        ),
      ).toMatchObject({ matchedCount: 2, modifiedCount: 2 })
      expect(await nativeReference.findOne({ _id: referenceIds[0] })).toMatchObject({
        tags: ["paid", "paid"],
        amount: 2,
      })
      expect(await nativeReference.findOne({ _id: referenceIds[1] })).toMatchObject({
        tags: ["open", "paid"],
        amount: 3,
      })
      expect(await nativeReference.findOne({ _id: referenceIds[2] })).toMatchObject({
        tags: ["open"],
        amount: 3,
      })
      findOneSpy.mockClear()
      findSpy.mockClear()
      expect(await native.findOne({ _id: ids[0] })).toMatchObject({
        tags: ["paid", "paid", "expedite"],
        amount: 2,
        shipping_address: { label_list: ["fragile"] },
      })
      expect(await native.findOne({ _id: ids[1] })).toMatchObject({
        tags: ["open", "paid", null],
        dates: [date],
        refs: [ref],
      })
      expect(await native.findOne({ _id: ids[2] })).toMatchObject({ tags: ["open"], amount: 3 })
      const legacyId = new api.ObjectId()
      await native.insertOne({
        _id: legacyId,
        status: "open",
        amount: 4,
        tags: "open",
        dates: [],
        refs: [],
      })
      await expect(
        bound.updateOne({ id: legacyId }, { $addToSet: { tags: "paid" } }),
      ).rejects.toBeInstanceOf(Error)
      const missingArrayId = new api.ObjectId()
      await native.insertOne({
        _id: missingArrayId,
        status: "open",
        amount: 5,
        dates: [],
        refs: [],
      })
      expect(
        await bound.updateOne({ id: missingArrayId }, { $addToSet: { tags: "paid" } }),
      ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
      expect(await native.findOne({ _id: missingArrayId })).toMatchObject({ tags: ["paid"] })
      const nullArrayId = new api.ObjectId()
      await native.insertOne({
        _id: nullArrayId,
        status: "open",
        amount: 6,
        tags: null,
        dates: [],
        refs: [],
      })
      await expect(
        bound.updateOne({ id: nullArrayId }, { $addToSet: { tags: "paid" } }),
      ).rejects.toBeInstanceOf(Error)
      const disjointId = new api.ObjectId()
      await native.insertOne({
        _id: disjointId,
        status: "open",
        amount: 0,
        tags: [],
        dates: [],
        refs: [],
      })
      for (const update of [
        { $push: { tags: "paid" }, $addToSet: { tags: "paid" } },
        { $set: { tags: ["paid"] }, $addToSet: { tags: "paid" } },
        { $unset: { tags: 1 }, $addToSet: { tags: "paid" } },
        { $inc: { amount: 1 }, $addToSet: { amount: 1 } },
      ])
        await expect(bound.updateOne({ id: disjointId }, update)).rejects.toBeInstanceOf(
          api.MongoShapeValidationError,
        )
      const partialResult = { modifiedCount: 1 }
      const updateError = Object.assign(
        new api.MongoServerError({ message: "controlled add-to-set failure", code: 91 }),
        { result: partialResult },
      )
      updateManySpy.mockClear()
      updateManySpy.mockRejectedValueOnce(updateError)
      await expect(bound.updateMany({}, { $addToSet: { tags: "paid" } })).rejects.toBe(updateError)
      expect(updateError.result).toBe(partialResult)
      expect(updateManySpy).toHaveBeenCalledTimes(1)
      expect(defaultCalls).toBe(0)
    } finally {
      await session.endSession()
    }
  })

  it("increments required numeric fields with the matching numeric value type", async () => {
    const { bound, ids, native } = await makePartialUpdateFixture("partial_update_numeric_types")
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

    expect(
      await bound.updateOne(
        { id: ids[1] },
        { $inc: { decimalAmount: api.Decimal128.fromString("1.5") } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect((await native.findOne({ _id: ids[1] })).decimalAmount.toString()).toBe("2.5")

    updateOneSpy.mockClear()
    for (const update of [
      { $inc: { decimalAmount: 1 } },
      { $inc: { nullableAmount: 1 } },
      { $inc: { optionalAmount: 1 } },
    ])
      await expect(bound.updateOne({ id: ids[1] }, update)).rejects.toBeInstanceOf(
        api.MongoShapeValidationError,
      )
    expect(updateOneSpy).not.toHaveBeenCalled()
  })

  it("updates a selected field while preserving a malformed unrelated stored field", async () => {
    const definition = api.collection("partial_update_legacy", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number(),
    })
    const native = first.collection("partial_update_legacy")
    const malformedId = new api.ObjectId()
    await native.insertOne({ _id: malformedId, status: "open", amount: "45" })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const findOneSpy = vi.spyOn(api.Collection.prototype, "findOne")
    const findSpy = vi.spyOn(api.Collection.prototype, "find")

    expect(await bound.updateOne({ id: malformedId }, { $set: { status: "paid" } })).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 1,
    })
    expect(findOneSpy).not.toHaveBeenCalled()
    expect(findSpy).not.toHaveBeenCalled()
    expect(await native.findOne({ _id: malformedId })).toMatchObject({
      status: "paid",
      amount: "45",
    })
    expect(await bound.findOne({ id: malformedId }, { projection: { status: 1 } })).toMatchObject({
      status: "paid",
    })
  })

  it.each([
    {
      name: "empty update",
      update: () => ({}),
      reason: "emptyUpdate",
      path: "update",
    },
    {
      name: "nullable nested parent",
      update: () => ({ $set: { "maybeShipping.label": "x" } }),
      reason: "unsafeNestedUpdate",
      path: "maybeShipping.label",
    },
    {
      name: "optional nested parent",
      update: () => ({ $set: { "optionalShipping.label": "x" } }),
      reason: "unsafeNestedUpdate",
      path: "optionalShipping.label",
    },
    {
      name: "array element path",
      update: () => ({ $set: { "tags.0": "x" } }),
      reason: "unsupportedUpdatePath",
      path: "update.$set.tags.0",
    },
    {
      name: "root ID",
      update: () => ({ $set: { id: new api.ObjectId() } }),
      reason: "immutableField",
      path: "id",
    },
    {
      name: "required unset",
      update: () => ({ $unset: { customerId: 1 } }),
      reason: "unsupportedUnset",
      path: "customerId",
    },
    {
      name: "nonnumeric increment",
      update: () => ({ $inc: { status: 1 } }),
      reason: "unsupportedIncrement",
      path: "status",
    },
    {
      name: "explicit undefined",
      update: () => ({ $set: { amount: undefined } }),
      reason: "typeMismatch",
      path: "amount",
    },
    {
      name: "mapped nested type mismatch",
      update: () => ({ $set: { "shipping.postalCode": 42 } }),
      reason: "typeMismatch",
      path: "shipping.postalCode",
    },
    {
      name: "overlapping parent and child paths",
      update: () => ({
        $set: { shipping: { postalCode: "x", revision: 1 }, "shipping.postalCode": "y" },
      }),
      reason: "overlappingPath",
      path: "shipping.postalCode",
    },
    {
      name: "hidden stored key in embedded value",
      update: () => ({
        $set: { shipping: { postalCode: "x", revision: 1, postal_code: "hidden" } },
      }),
      reason: "unknownField",
      path: "shipping.postal_code",
    },
    {
      name: "hidden stored key in array document",
      update: () => ({ $set: { addresses: [{ postalCode: "x", postal_code: "hidden" }] } }),
      reason: "unknownField",
      path: "addresses.0.postal_code",
    },
    {
      name: "incomplete embedded value",
      update: () => ({ $set: { shipping: { postalCode: "x" } } }),
      reason: "missingField",
      path: "shipping.revision",
    },
    {
      name: "repeated path across operators",
      update: () => ({ $set: { "shipping.revision": 2 }, $inc: { "shipping.revision": 1 } }),
      reason: "overlappingPath",
      path: "shipping.revision",
    },
  ])("rejects $name before the driver call", async ({ update, reason, path }) => {
    const { bound } = await makePartialUpdateFixture("partial_update_invalid")
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

    const error = await validationError(bound.updateOne({ customerId: "c1" }, update()))
    expect(error).toMatchObject({ operation: "updateOne", phase: "input", reason, path })
    expect(updateOneSpy).not.toHaveBeenCalled()
  })

  it("maps nested update errors to application and stored field paths", async () => {
    const { bound } = await makePartialUpdateFixture("partial_update_error_paths")
    const error = await validationError(
      bound.updateOne({ id }, { $set: { "shipping.postalCode": 42 } }),
    )

    expect(error).toMatchObject({
      operation: "updateOne",
      phase: "input",
      path: "shipping.postalCode",
      storedPath: "shipping.postal_code",
      reason: "typeMismatch",
      expected: "string",
      actual: "number",
    })
  })

  it("guards nested changes with unconditional parent conditions for every update operator", async () => {
    const definition = api.collection("guarded_nested_changes", {
      id: api.objectId("_id"),
      shipping: api
        .object("shipping_address", {
          postalCode: api.string("postal_code"),
          revision: api.number(),
          label: api.string().optional(),
        })
        .nullable()
        .optional(),
      optionalAddress: api
        .object("optional_address", { postalCode: api.string("postal_code") })
        .optional(),
    })
    const native = first.collection("guarded_nested_changes")
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    const optionalAddressId = new api.ObjectId()
    await native.insertMany([
      { _id: ids[0], shipping_address: { postal_code: "10558", revision: 1, label: "old" } },
      { _id: ids[1], shipping_address: null },
      { _id: ids[2] },
      { _id: optionalAddressId, optional_address: { postal_code: "10000" } },
    ])
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")

    const storedBefore = await native.findOne({ _id: ids[0] })
    expect(
      await bound.updateOne(
        { id: ids[0], shipping: { $hasValue: true } },
        { $set: { "shipping.postalCode": "11527" } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    const postalCommand = commands.findLast(
      (event) =>
        event.commandName === "update" && event.command.update === "guarded_nested_changes",
    )
    expect(postalCommand.command.updates[0]).toMatchObject({
      q: {
        $and: expect.arrayContaining([
          { _id: ids[0] },
          { shipping_address: { $exists: true, $ne: null } },
        ]),
      },
      u: { $set: { "shipping_address.postal_code": "11527" } },
    })
    const storedAfter = await native.findOne({ _id: ids[0] })
    expect(storedAfter).toStrictEqual({
      ...storedBefore,
      shipping_address: { ...storedBefore.shipping_address, postal_code: "11527" },
    })
    expect(
      await bound.updateOne(
        {
          shipping: { $hasValue: true },
          $or: [{ id: ids[0] }, { id: ids[1] }],
        },
        { $set: { "shipping.postalCode": "11527" } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 0 })
    expect(
      await bound.updateOne(
        { $and: [{ id: ids[0] }, { shipping: { $ne: null } }] },
        { $inc: { "shipping.revision": 2 } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(
      await bound.updateMany(
        { id: ids[0], shipping: { $hasValue: true } },
        { $unset: { "shipping.label": 1 } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(updateOneSpy.mock.calls[0][0]).toMatchObject({
      $and: expect.arrayContaining([{ shipping_address: { $exists: true, $ne: null } }]),
    })
    expect(updateOneSpy.mock.calls[0][1]).toMatchObject({
      $set: { "shipping_address.postal_code": "11527" },
    })
    expect(await native.findOne({ _id: ids[0] })).toMatchObject({
      shipping_address: { postal_code: "11527", revision: 3 },
    })
    expect(await native.findOne({ _id: ids[0] })).not.toHaveProperty("shipping_address.label")

    expect(
      await bound.updateMany(
        { shipping: { $hasValue: true } },
        { $set: { "shipping.postalCode": "10001" } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(updateManySpy.mock.calls.at(-1)[0]).toMatchObject({
      $and: expect.arrayContaining([{ shipping_address: { $exists: true, $ne: null } }]),
    })
    expect(await native.findOne({ _id: ids[1] })).toStrictEqual({
      _id: ids[1],
      shipping_address: null,
    })
    expect(await native.findOne({ _id: ids[2] })).toStrictEqual({ _id: ids[2] })
    expect(
      await bound.updateOne(
        { id: optionalAddressId, optionalAddress: { $hasValue: true } },
        { $set: { "optionalAddress.postalCode": "10004" } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(await native.findOne({ _id: optionalAddressId })).toStrictEqual({
      _id: optionalAddressId,
      optional_address: { postal_code: "10004" },
    })
    expect(
      await bound.updateOne(
        { id: ids[1], shipping: { $hasValue: true } },
        { $set: { "shipping.postalCode": "10002" } },
      ),
    ).toStrictEqual({ matchedCount: 0, modifiedCount: 0 })
    expect(
      await bound.updateOne(
        { id: ids[2], shipping: { $ne: null } },
        { $set: { "shipping.postalCode": "10003" } },
      ),
    ).toStrictEqual({ matchedCount: 0, modifiedCount: 0 })
    expect(
      await bound.updateOne(
        { id: ids[2] },
        { $set: { shipping: { postalCode: "10005", revision: 5, label: "created" } } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(await native.findOne({ _id: ids[2] })).toStrictEqual({
      _id: ids[2],
      shipping_address: { postal_code: "10005", revision: 5, label: "created" },
    })

    updateOneSpy.mockClear()
    updateManySpy.mockClear()
    for (const filter of [
      { id: ids[0] },
      { shipping: { $exists: true } },
      { $or: [{ id: ids[0] }, { shipping: { $ne: null } }] },
      {
        $or: [
          { id: ids[0], shipping: { $hasValue: true } },
          { id: ids[1], shipping: { $hasValue: true } },
        ],
      },
      { $and: [{ id: ids[0] }, { $or: [{ shipping: { $hasValue: true } }, { id: ids[1] }] }] },
    ]) {
      await expect(
        bound.updateOne(filter, { $set: { "shipping.postalCode": "10558" } }),
      ).rejects.toMatchObject({
        operation: "updateOne",
        phase: "input",
        path: "shipping.postalCode",
        reason: "unsafeNestedUpdate",
      })
    }
    const emptyFilter = { shipping: { $hasValue: true } }
    delete emptyFilter.shipping
    for (const filter of [{}, emptyFilter]) {
      await expect(
        bound.updateOne(filter, { $set: { "shipping.postalCode": "10558" } }),
      ).rejects.toMatchObject({ path: "shipping.postalCode", reason: "unsafeNestedUpdate" })
      await expect(
        bound.updateMany(filter, { $set: { "shipping.postalCode": "10558" } }),
      ).rejects.toMatchObject({ path: "shipping.postalCode", reason: "unsafeNestedUpdate" })
    }
    await expect(
      bound.updateMany({ id: ids[0] }, { $set: { "shipping.postalCode": 10558 } }),
    ).rejects.toMatchObject({
      operation: "updateMany",
      phase: "input",
      path: "shipping.postalCode",
      storedPath: "shipping_address.postal_code",
      reason: "unsafeNestedUpdate",
    })
    await expect(
      bound.updateOne(
        { shipping: { $hasValue: true } },
        { $set: { "shipping.postalCode": 10558 } },
      ),
    ).rejects.toMatchObject({
      path: "shipping.postalCode",
      storedPath: "shipping_address.postal_code",
      reason: "typeMismatch",
      expected: "string",
      actual: "number",
    })
    expect(updateOneSpy).not.toHaveBeenCalled()
    expect(updateManySpy).not.toHaveBeenCalled()

    let enumerations = 0
    const unstableFilter = new Proxy(
      { id: ids[0], shipping: { $hasValue: true } },
      {
        ownKeys(target) {
          enumerations += 1
          return enumerations === 1 ? ["id"] : Reflect.ownKeys(target)
        },
      },
    )
    await expect(
      bound.updateOne(unstableFilter, { $set: { "shipping.postalCode": "10558" } }),
    ).rejects.toMatchObject({ path: "shipping.postalCode", reason: "unsafeNestedUpdate" })
    expect(updateOneSpy).not.toHaveBeenCalled()
    expect(enumerations).toBe(1)
  })

  it("allows literal and dynamically empty updateMany filters to update their separate sets", async () => {
    const results = []
    for (const [name, makeFilter] of [
      ["partial_update_empty_literal", () => ({})],
      [
        "partial_update_empty_dynamic",
        () => {
          const filter = { status: "open" }
          delete filter.status
          return filter
        },
      ],
    ]) {
      const definition = api.collection(name, {
        id: api.objectId("_id"),
        status: api.string(),
      })
      const native = first.collection(name)
      const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
      await native.insertMany(ids.map((_id) => ({ _id, status: "open" })))
      const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

      expect(await bound.updateMany(makeFilter(), { $set: { status: "paid" } })).toStrictEqual({
        matchedCount: 3,
        modifiedCount: 3,
      })
      const rows = await native.find({}).toArray()
      results.push({
        ids: new Set(rows.map((row) => row._id.toHexString())),
        statuses: rows.map((row) => row.status).sort(),
      })
      expect(results.at(-1).ids).toEqual(new Set(ids.map((value) => value.toHexString())))
    }
    expect(results.map((result) => result.statuses)).toEqual([
      ["paid", "paid", "paid"],
      ["paid", "paid", "paid"],
    ])
  })

  it.each([
    ["deleteOne", 1, 1],
    ["deleteMany", 2, 0],
  ])(
    "%s deletes the mapped customer matches and preserves other customers",
    async (operation, expectedDeleted, limit) => {
      const definition = api.collection(`mapped_${operation}_orders`, {
        id: api.objectId("_id"),
        customerId: api.string("customer_id"),
        status: api.oneOf(["open", "paid"]),
      })
      const native = first.collection(`mapped_${operation}_orders`)
      const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
      await native.insertMany([
        { _id: ids[0], customer_id: "c1", status: "open" },
        { _id: ids[1], customer_id: "c1", status: "open" },
        { _id: ids[2], customer_id: "c2", status: "open" },
      ])
      const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
      const session = client.startSession()
      const deleteSpy = vi.spyOn(api.Collection.prototype, operation)
      try {
        commands.length = 0
        const customerOrders = await native.find({ customer_id: "c1" }).toArray()
        expect(customerOrders).toHaveLength(2)
        expect(await bound[operation]({ customerId: "c1" }, { session })).toBe(expectedDeleted)
        expect(deleteSpy.mock.calls.at(-1)?.[1]?.session).toBe(session)
        expect(deleteSpy.mock.calls.at(-1)?.[0]).toStrictEqual({ customer_id: "c1" })
        const deleteCommand = commands.find((event) => event.commandName === "delete")
        expect(deleteCommand?.command.deletes).toEqual([{ q: { customer_id: "c1" }, limit }])
        const remainingCustomerOrders = await native.find({ customer_id: "c1" }).toArray()
        expect(remainingCustomerOrders).toHaveLength(2 - expectedDeleted)
        expect(
          remainingCustomerOrders.every((row) => [ids[0], ids[1]].some((id) => id.equals(row._id))),
        ).toBe(true)
        expect(await bound[operation]({ customerId: "missing" }, { session })).toBe(0)
        expect(await native.find({ customer_id: "c2" }).toArray()).toMatchObject([
          { _id: ids[2], customer_id: "c2" },
        ])
      } finally {
        await session.endSession()
      }
    },
  )

  it.each([
    ["literal", () => ({})],
    [
      "dynamically emptied",
      () => {
        const filter = { customerId: "c1" }
        delete filter.customerId
        return filter
      },
    ],
  ])("rejects a %s empty deleteOne filter before the driver call", async (_name, makeFilter) => {
    const definition = api.collection("empty_single_delete_filter", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const deleteOneSpy = vi.spyOn(api.Collection.prototype, "deleteOne")
    const error = await validationError(bound.deleteOne(makeFilter()))
    expect(error).toMatchObject({
      operation: "deleteOne",
      phase: "input",
      path: "filter",
      reason: "emptyFilter",
    })
    expect(deleteOneSpy).not.toHaveBeenCalled()
  })

  it.each([
    ["literal", () => ({})],
    [
      "dynamically emptied",
      () => {
        const filter = { status: "open" }
        delete filter.status
        return filter
      },
    ],
  ])("allows a %s deleteMany filter to delete all three matches", async (_name, makeFilter) => {
    const definition = api.collection("empty_multi_delete_filter", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const native = first.collection("empty_multi_delete_filter")
    await native.insertMany(
      ["open", "open", "open"].map((status) => ({ _id: new api.ObjectId(), status })),
    )
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

    expect(await bound.deleteMany(makeFilter())).toBe(3)
    expect(await native.countDocuments({})).toBe(0)
  })

  it.each(["deleteOne", "deleteMany"])(
    "rejects unsupported %s options before a driver call",
    async (operation) => {
      const definition = api.collection(`unsupported_${operation}_options`, {
        id: api.objectId("_id"),
        status: api.string(),
      })
      const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
      const deleteSpy = vi.spyOn(api.Collection.prototype, operation)
      await expect(bound[operation]({ status: "open" }, { limit: 1 })).rejects.toMatchObject({
        operation,
        phase: "input",
        path: "limit",
        reason: "unsupportedOption",
      })
      expect(deleteSpy).not.toHaveBeenCalled()
    },
  )

  it.each([
    ["deleteOne", "missing"],
    ["deleteMany", "missing"],
    ["deleteOne", "hidden"],
    ["deleteMany", "hidden"],
  ])(
    "rejects %s with a %s filter without calling either driver method",
    async (operation, kind) => {
      const definition = api.collection(`invalid_${operation}_${kind}_filter`, {
        id: api.objectId("_id"),
        status: api.string(),
      })
      const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
      const deleteOneSpy = vi.spyOn(api.Collection.prototype, "deleteOne")
      const deleteManySpy = vi.spyOn(api.Collection.prototype, "deleteMany")
      const call =
        kind === "missing" ? bound[operation]() : bound[operation]({ status: "open", hidden: true })
      const error = await validationError(call)
      expect(error).toMatchObject(
        kind === "missing"
          ? { operation, phase: "input", path: "filter", reason: "invalidFilter" }
          : { operation, phase: "input", path: "hidden" },
      )
      expect(deleteOneSpy).not.toHaveBeenCalled()
      expect(deleteManySpy).not.toHaveBeenCalled()
    },
  )

  it.each(["deleteOne", "deleteMany"])("preserves %s driver error identity", async (operation) => {
    const definition = api.collection(`driver_error_${operation}`, {
      id: api.objectId("_id"),
      status: api.string(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const deleteSpy = vi.spyOn(api.Collection.prototype, operation)
    const driverError = new api.MongoServerError({ message: "controlled delete failure", code: 91 })
    deleteSpy.mockRejectedValueOnce(driverError)
    await expect(bound[operation]({ status: "open" })).rejects.toBe(driverError)
  })

  it.each(["deleteOne", "deleteMany"])(
    "rejects an unacknowledged %s result without its count",
    async (operation) => {
      const definition = api.collection(`unacknowledged_${operation}_result`, {
        id: api.objectId("_id"),
        status: api.string(),
      })
      const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
      const deleteSpy = vi.spyOn(api.Collection.prototype, operation)
      deleteSpy.mockImplementationOnce(async () => ({ acknowledged: false, deletedCount: 99 }))
      const error = await validationError(bound[operation]({ status: "open" }))
      expect(error).toMatchObject({
        operation,
        phase: "result",
        reason: "unacknowledged",
      })
      expect(error.deletedCount).toBeUndefined()
    },
  )

  it("rejects inherited unacknowledged delete concern before driver calls", async () => {
    const unacknowledgedClient = new api.MongoClient(process.env.MONGODB_URI, {
      writeConcern: { w: 0 },
      monitorCommands: true,
    })
    await unacknowledgedClient.connect()
    try {
      const definition = api.collection("unacknowledged_deletes", {
        id: api.objectId("_id"),
        status: api.string(),
      })
      const bound = api.mongoshape(unacknowledgedClient.db(first.databaseName), {
        schema: { orders: definition },
      }).orders
      const deleteOneSpy = vi.spyOn(api.Collection.prototype, "deleteOne")
      const deleteManySpy = vi.spyOn(api.Collection.prototype, "deleteMany")
      await expect(bound.deleteOne({ status: "open" })).rejects.toMatchObject({
        operation: "deleteOne",
        path: "writeConcern",
        reason: "unacknowledgedWrite",
      })
      await expect(bound.deleteMany({})).rejects.toMatchObject({
        operation: "deleteMany",
        path: "writeConcern",
        reason: "unacknowledgedWrite",
      })
      expect(deleteOneSpy).not.toHaveBeenCalled()
      expect(deleteManySpy).not.toHaveBeenCalled()

      const acknowledgedDatabase = unacknowledgedClient.db(first.databaseName, {
        writeConcern: { w: 1 },
      })
      const acknowledgedId = new api.ObjectId()
      await acknowledgedDatabase.collection("unacknowledged_deletes").insertOne({
        _id: acknowledgedId,
        status: "open",
      })
      const acknowledgedBound = api.mongoshape(acknowledgedDatabase, {
        schema: { orders: definition },
      }).orders
      const deleteCommands = []
      const commandListener = (event) => {
        if (event.commandName === "delete" && event.command.delete === "unacknowledged_deletes")
          deleteCommands.push(event.command)
      }
      unacknowledgedClient.on("commandStarted", commandListener)
      expect(await acknowledgedBound.deleteOne({ id: acknowledgedId })).toBe(1)
      expect(deleteCommands.at(-1)?.writeConcern).toEqual({ w: 1 })
      unacknowledgedClient.off("commandStarted", commandListener)
    } finally {
      await unacknowledgedClient.close()
    }
  })

  it.each([
    ["literal", () => ({})],
    [
      "dynamically emptied",
      () => {
        const filter = { customerId: "c1" }
        delete filter.customerId
        return filter
      },
    ],
  ])("rejects a %s empty updateOne filter before the driver call", async (_name, makeFilter) => {
    const definition = api.collection("empty_single_update_filter", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

    const error = await validationError(bound.updateOne(makeFilter(), { $set: { status: "paid" } }))
    expect(error).toMatchObject({
      operation: "updateOne",
      phase: "input",
      path: "filter",
      reason: "emptyFilter",
    })
    expect(updateOneSpy).not.toHaveBeenCalled()
  })

  it("rejects an updateOne filter whose only OR branch can match every document", async () => {
    const definition = api.collection("unrestricted_update_filter", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")

    await expect(
      bound.updateOne({ $or: [{ id }, {}] }, { $set: { status: "paid" } }),
    ).rejects.toMatchObject({
      operation: "updateOne",
      phase: "input",
      path: "filter",
      reason: "emptyFilter",
    })
    expect(updateOneSpy).not.toHaveBeenCalled()
  })

  it("allows a restricted updateOne filter alongside an unrestricted OR branch", async () => {
    const definition = api.collection("restricted_update_filter", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const native = first.collection("restricted_update_filter")
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    await native.insertMany(ids.map((_id) => ({ _id, status: "open" })))
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

    expect(
      await bound.updateOne(
        { id: ids[0], $or: [{ status: "paid" }, {}] },
        { $set: { status: "paid" } },
      ),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect((await native.find({}).toArray()).map((row) => row.status).sort()).toEqual([
      "open",
      "open",
      "paid",
    ])
  })

  it("updates one document when multiple documents match", async () => {
    const definition = api.collection("single_update_multiple_matches", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const native = first.collection("single_update_multiple_matches")
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    await native.insertMany(ids.map((_id) => ({ _id, status: "open" })))
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

    expect(await bound.updateOne({ status: "open" }, { $set: { status: "paid" } })).toStrictEqual({
      matchedCount: 1,
      modifiedCount: 1,
    })
    expect((await native.find({}).toArray()).filter((row) => row.status === "paid")).toHaveLength(1)
  })

  it("maps and permits a nested stored `_id` change", async () => {
    const definition = api.collection("nested_id_update", {
      id: api.objectId("_id"),
      metadata: api.object({ id: api.objectId("_id") }),
    })
    const native = first.collection("nested_id_update")
    const rootId = new api.ObjectId()
    const nestedId = new api.ObjectId()
    const replacementId = new api.ObjectId()
    await native.insertOne({ _id: rootId, metadata: { _id: nestedId } })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders

    expect(
      await bound.updateOne({ id: rootId }, { $set: { "metadata.id": replacementId } }),
    ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
    expect(await native.findOne({ _id: rootId })).toMatchObject({
      _id: rootId,
      metadata: { _id: replacementId },
    })
  })

  it("shares the caller's session with a direct audit insert and preserves driver failures", async () => {
    const definition = api.collection("transactional_updates", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const native = first.collection("transactional_updates")
    const audit = first.collection("transactional_update_audit")
    const committedId = new api.ObjectId()
    const abortedId = new api.ObjectId()
    await native.insertMany([
      { _id: committedId, status: "open" },
      { _id: abortedId, status: "open" },
    ])
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const updateSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    const run = async (id, shouldCommit) => {
      const session = client.startSession()
      session.startTransaction()
      try {
        await bound.updateOne({ id }, { $set: { status: "paid" } }, { session })
        await audit.insertOne({ orderId: id }, { session })
        if (shouldCommit) await session.commitTransaction()
        else await session.abortTransaction()
      } finally {
        await session.endSession()
      }
    }
    await run(committedId, true)
    await run(abortedId, false)
    expect(await native.findOne({ _id: committedId })).toMatchObject({ status: "paid" })
    expect(await native.findOne({ _id: abortedId })).toMatchObject({ status: "open" })
    expect(await audit.countDocuments({ orderId: committedId })).toBe(1)
    expect(await audit.countDocuments({ orderId: abortedId })).toBe(0)
    expect(updateSpy.mock.calls.slice(-2).every((call) => call[2]?.session)).toBe(true)
  })

  it("preserves update driver errors and rejects unacknowledged results", async () => {
    const definition = api.collection("update_result_errors", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const errorId = new api.ObjectId()
    const updateSpy = vi.spyOn(api.Collection.prototype, "updateOne")
    const driverError = new api.MongoServerError({ message: "controlled update failure", code: 91 })
    updateSpy.mockRejectedValueOnce(driverError)
    await expect(bound.updateOne({ id: errorId }, { $set: { status: "open" } })).rejects.toBe(
      driverError,
    )
    updateSpy.mockImplementationOnce(async () => ({
      acknowledged: false,
      matchedCount: 0,
      modifiedCount: 0,
    }))
    await expect(
      bound.updateOne({ id: errorId }, { $set: { status: "open" } }),
    ).rejects.toMatchObject({
      operation: "updateOne",
      phase: "result",
      reason: "unacknowledged",
    })
  })

  it("rejects inherited unacknowledged update concern before contacting the driver", async () => {
    const unacknowledgedClient = new api.MongoClient(process.env.MONGODB_URI, {
      writeConcern: { w: 0 },
    })
    await unacknowledgedClient.connect()
    try {
      const definition = api.collection("unacknowledged_updates", {
        id: api.objectId("_id"),
        status: api.string().optional().default("open"),
      })
      const bound = api.mongoshape(unacknowledgedClient.db(first.databaseName), {
        schema: { orders: definition },
      }).orders
      const updateOneSpy = vi.spyOn(api.Collection.prototype, "updateOne")
      const updateManySpy = vi.spyOn(api.Collection.prototype, "updateMany")
      const oneError = await validationError(bound.updateOne({ id }, { $set: { status: "paid" } }))
      const manyError = await validationError(bound.updateMany({}, { $set: { status: "paid" } }))
      expect(oneError).toMatchObject({
        operation: "updateOne",
        path: "writeConcern",
        reason: "unacknowledgedWrite",
      })
      expect(manyError).toMatchObject({
        operation: "updateMany",
        path: "writeConcern",
        reason: "unacknowledgedWrite",
      })
      expect(updateOneSpy).not.toHaveBeenCalled()
      expect(updateManySpy).not.toHaveBeenCalled()
      const acknowledgedDatabase = unacknowledgedClient.db(first.databaseName, {
        writeConcern: { w: 1 },
      })
      const acknowledgedId = new api.ObjectId()
      await acknowledgedDatabase
        .collection("unacknowledged_updates")
        .insertOne({ _id: acknowledgedId, status: "open" })
      const acknowledgedBound = api.mongoshape(acknowledgedDatabase, {
        schema: { orders: definition },
      }).orders
      expect(
        await acknowledgedBound.updateOne({ id: acknowledgedId }, { $set: { status: "paid" } }),
      ).toStrictEqual({
        matchedCount: 1,
        modifiedCount: 1,
      })

      const transactionalId = new api.ObjectId()
      await acknowledgedDatabase
        .collection("unacknowledged_updates")
        .insertOne({ _id: transactionalId, status: "open" })
      const transactionSession = unacknowledgedClient.startSession()
      const transactionSpy = vi.spyOn(api.Collection.prototype, "updateOne")
      try {
        transactionSession.startTransaction({ writeConcern: { w: 1 } })
        expect(
          await bound.updateOne(
            { id: transactionalId },
            { $set: { status: "paid" } },
            { session: transactionSession },
          ),
        ).toStrictEqual({ matchedCount: 1, modifiedCount: 1 })
        expect(transactionSpy.mock.calls.at(-1)?.[2]?.session).toBe(transactionSession)
        await transactionSession.commitTransaction()
      } finally {
        await transactionSession.endSession()
      }
      expect(
        await acknowledgedDatabase
          .collection("unacknowledged_updates")
          .findOne({ _id: transactionalId }),
      ).toMatchObject({ status: "paid" })
    } finally {
      await unacknowledgedClient.close()
    }
  })

  it("preserves a multi-update driver error and its partial result by identity", async () => {
    const definition = api.collection("multi_update_driver_error", {
      id: api.objectId("_id"),
      status: api.string(),
    })
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const partialResult = { modifiedCount: 1 }
    const driverError = Object.assign(
      new api.MongoServerError({ message: "controlled multi-update failure", code: 91 }),
      { result: partialResult },
    )
    const updateManySpy = vi
      .spyOn(api.Collection.prototype, "updateMany")
      .mockRejectedValueOnce(driverError)

    await expect(bound.updateMany({}, { $set: { status: "paid" } })).rejects.toBe(driverError)
    expect(driverError.result).toBe(partialResult)
    expect(updateManySpy).toHaveBeenCalledTimes(1)
  })

  it("preserves a partial result when an ordered multi-update hits a unique key", async () => {
    const definition = api.collection("partial_update_failure", {
      id: api.objectId("_id"),
      token: api.string(),
    })
    const native = first.collection("partial_update_failure")
    await native.createIndex({ token: 1 }, { unique: true })
    const ids = [new api.ObjectId(), new api.ObjectId(), new api.ObjectId()]
    await native.insertMany(ids.map((_id, index) => ({ _id, token: `token-${index}` })))
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    await expect(bound.updateMany({}, { $set: { token: "same-token" } })).rejects.toMatchObject({
      code: 11000,
    })
    const rows = await native.find({}).toArray()
    expect(rows.filter((row) => row.token === "same-token")).toHaveLength(1)
    expect(rows.filter((row) => row.token !== "same-token")).toHaveLength(2)
  })

  it("builds a reusable paid-order report with mapped fields and validated rows", async () => {
    const definition = api.collection("paid_order_reports", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]),
    })
    const native = first.collection("paid_order_reports")
    await native.insertMany([
      { _id: new api.ObjectId(), customer_id: "c1", amount: 65, status: "paid" },
      { _id: new api.ObjectId(), customer_id: "c1", amount: 45, status: "paid" },
      { _id: new api.ObjectId(), customer_id: "c2", amount: 65, status: "paid" },
      { _id: new api.ObjectId(), customer_id: "c2", amount: 45, status: "open" },
    ])
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const session = client.startSession()
    const cursors = []
    const driverAggregate = api.Collection.prototype.aggregate
    const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
    aggregate.mockImplementation(function (...args) {
      const cursor = driverAggregate.apply(this, args)
      cursors.push({ cursor, close: vi.spyOn(cursor, "close") })
      return cursor
    })
    try {
      const byStatus = { status: "paid" }
      const grouping = { _id: "$customerId", total: { $sum: "$amount" } }
      const totals = bound.aggregate({ session }).match(byStatus).group(grouping)
      byStatus.status = "open"
      grouping.total.$sum = "$status"
      const qualifying = totals.match({ total: { $gte: 100 } })
      expect(aggregate).not.toHaveBeenCalled()

      await expect(qualifying.toArray()).resolves.toStrictEqual([{ _id: "c1", total: 110 }])
      await expect(
        totals.project({ _id: 0, customerId: "$_id", total: 1 }).toArray(),
      ).resolves.toEqual(
        expect.arrayContaining([
          { customerId: "c1", total: 110 },
          { customerId: "c2", total: 65 },
        ]),
      )
      const sourceTotals = await totals.toArray()
      expect(sourceTotals).toHaveLength(2)
      expect(sourceTotals).toEqual(
        expect.arrayContaining([
          { _id: "c1", total: 110 },
          { _id: "c2", total: 65 },
        ]),
      )
      const asyncRows = []
      for await (const row of qualifying) asyncRows.push(row)
      expect(asyncRows).toStrictEqual([{ _id: "c1", total: 110 }])
      expect(await totals.toArray()).toHaveLength(2)
      expect(
        await bound
          .aggregate()
          .match({ status: "paid" })
          .group({
            _id: "$customerId",
            total: { $sum: "$amount" },
          })
          .match({ total: { $gte: 100 } })
          .toArray(),
      ).toStrictEqual([{ _id: "c1", total: 110 }])
      expect(aggregate).toHaveBeenCalledTimes(6)
      expect(aggregate.mock.calls.slice(0, 4).every((call) => call[1]?.session === session)).toBe(
        true,
      )
      expect(aggregate.mock.calls[5][1]?.session).toBeUndefined()
      expect(aggregate.mock.calls[0][0]).toStrictEqual([
        { $match: { status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
        { $match: { total: { $gte: 100 } } },
      ])
      expect(aggregate.mock.calls[3][0]).toStrictEqual(aggregate.mock.calls[0][0])
      expect(cursors.slice(0, 6).every(({ close }) => close.mock.calls.length > 0)).toBe(true)

      for await (const _row of qualifying) break
      expect(cursors[6].close).toHaveBeenCalledOnce()

      await expect(
        qualifying
          .group({ _id: null, sum: { $sum: "$total" }, customers: { $count: {} } })
          .toArray(),
      ).resolves.toStrictEqual([{ _id: null, sum: 110, customers: 1 }])
      await expect(
        totals
          .match({ total: { $gte: 1000 } })
          .group({ _id: null, sum: { $sum: "$total" }, customers: { $count: {} } })
          .toArray(),
      ).resolves.toStrictEqual([])

      aggregate.mockClear()
      const savedMatch = { status: "paid" }
      const savedGroup = {
        _id: "$customerId",
        total: { $sum: "$amount" },
        count: { $count: {} },
      }
      const savedPipeline = bound
        .aggregate()
        .match(savedMatch)
        .sort({ amount: -1 })
        .skip(0)
        .limit(10)
        .group(savedGroup)
        .sort({ _id: 1 })
        .project({ _id: 0, customerId: "$_id", total: 1, count: 1 })
      savedMatch.status = "open"
      savedGroup.total.$sum = "$status"
      const savedRows = await savedPipeline.toArray()
      expect(savedRows).toStrictEqual([
        { customerId: "c1", total: 110, count: 2 },
        { customerId: "c2", total: 65, count: 1 },
      ])
      const factoryPipeline = () =>
        bound
          .aggregate()
          .match({ status: "paid" })
          .sort({ amount: -1 })
          .skip(0)
          .limit(10)
          .group({
            _id: "$customerId",
            total: { $sum: "$amount" },
            count: { $count: {} },
          })
          .sort({ _id: 1 })
          .project({ _id: 0, customerId: "$_id", total: 1, count: 1 })
      const factoryRows = []
      for await (const row of factoryPipeline()) factoryRows.push(row)
      expect(factoryRows).toStrictEqual(savedRows)
      const expectedStages = [
        { $match: { status: "paid" } },
        { $sort: new Map([["amount", -1]]) },
        { $skip: 0 },
        { $limit: 10 },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" }, count: { $count: {} } } },
        { $sort: new Map([["_id", 1]]) },
        { $project: { _id: 0, customerId: "$_id", total: 1, count: 1 } },
      ]
      expect(aggregate.mock.calls.map(([stages]) => stages)).toStrictEqual([
        expectedStages,
        expectedStages,
      ])

      const malformedNative = first.collection("paid_order_aggregate_legacy")
      await malformedNative.insertMany([
        { _id: new api.ObjectId(), customer_id: "c3", amount: 65, status: "paid" },
        { _id: new api.ObjectId(), customer_id: "c3", amount: "45", status: "paid" },
        { _id: new api.ObjectId(), amount: 30, status: "paid" },
      ])
      const malformedBound = api.mongoshape(first, {
        schema: {
          orders: api.collection("paid_order_aggregate_legacy", {
            id: api.objectId("_id"),
            customerId: api.string("customer_id"),
            amount: api.number(),
            status: api.oneOf(["open", "paid"]),
          }),
        },
      }).orders
      const invalidKey = await validationError(
        malformedBound
          .aggregate()
          .match({ amount: 30, customerId: { $exists: false } })
          .group({ _id: "$customerId", total: { $sum: "$amount" } })
          .toArray(),
      )
      expect(invalidKey).toMatchObject({
        operation: "aggregate",
        phase: "result",
        path: "_id",
        reason: "typeMismatch",
        expected: "string",
        actual: "null",
      })
      expect(cursors.at(-1).close).toHaveBeenCalledOnce()

      const beforeInvalid = aggregate.mock.calls.length
      expect(() => bound.aggregate({ limit: 1 })).toThrow(api.MongoShapeValidationError)
      expect(() => bound.aggregate({ session }, { session })).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", total: { $sum: "$status" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.aggregate().group({
          _id: "$customerId",
          total: {
            get $sum() {
              throw new Error("must not run")
            },
          },
        }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.aggregate().group({ _id: "$notAField", total: { $sum: "$amount" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() => totals.match({ status: "paid" })).toThrow(api.MongoShapeValidationError)
      expect(() => totals.match({ total: { $gte: 100 } }, "extra")).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() => totals.group({ _id: "$customerId", sum: { $sum: "$amount" } }, "extra")).toThrow(
        api.MongoShapeValidationError,
      )
      expect(aggregate).toHaveBeenCalledTimes(beforeInvalid)

      const driverFailure = new Error("aggregate cursor failed")
      const failingCursor = driverAggregate.call(native, [])
      const close = vi.spyOn(failingCursor, "close")
      vi.spyOn(failingCursor, "next").mockRejectedValueOnce(driverFailure)
      aggregate.mockImplementationOnce(() => failingCursor)
      await expect(bound.aggregate().toArray()).rejects.toBe(driverFailure)
      expect(close).toHaveBeenCalledOnce()

      const prototypeAliasRows = await bound
        .aggregate()
        .match({ status: "paid" })
        .group({ _id: "$customerId", ["__proto__"]: { $sum: "$amount" } })
        .toArray()
      expect(prototypeAliasRows).toHaveLength(2)
      expect(prototypeAliasRows.every((row) => Object.hasOwn(row, "__proto__"))).toBe(true)
      expect(prototypeAliasRows.map(({ _id, __proto__: sum }) => [_id, sum]).sort()).toStrictEqual([
        ["c1", 110],
        ["c2", 65],
      ])

      const emptyDefinition = api.collection("empty_pipeline_reports", {
        id: api.objectId("_id"),
        customerId: api.string("customer_id"),
        amount: api.number(),
      })
      const emptyNative = first.collection("empty_pipeline_reports")
      const emptyId = new api.ObjectId()
      await emptyNative.insertOne({ _id: emptyId, customer_id: "c9", amount: 25 })
      const emptyBound = api.mongoshape(first, { schema: { orders: emptyDefinition } }).orders
      expect(await emptyBound.aggregate().toArray()).toStrictEqual([
        { id: emptyId, customerId: "c9", amount: 25 },
      ])
    } finally {
      await session.endSession()
      await native.drop()
      await first
        .collection("paid_order_aggregate_legacy")
        .drop()
        .catch(() => undefined)
      await first
        .collection("empty_pipeline_reports")
        .drop()
        .catch(() => undefined)
    }
  })

  const seedRankedBranches = async () => {
    const name = `ranked_branch_${new api.ObjectId().toHexString()}`
    const definition = api.collection(name, {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]),
    })
    await first.collection(name).insertMany([
      { _id: new api.ObjectId(), customer_id: "c1", amount: 65, status: "paid" },
      { _id: new api.ObjectId(), customer_id: "c1", amount: 45, status: "paid" },
      { _id: new api.ObjectId(), customer_id: "c2", amount: 65, status: "paid" },
      { _id: new api.ObjectId(), customer_id: "c2", amount: 45, status: "open" },
    ])
    const session = client.startSession()
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const totals = bound
      .aggregate({ session })
      .match({ status: "paid" })
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
    return { name, session, bound, totals }
  }

  it("ranks totals and projects the leaderboard rows", async () => {
    const { name, session, totals } = await seedRankedBranches()
    const ranking = { total: -1, _id: 1 }
    const ranked = totals.sort(ranking).limit(10).project({ _id: 0, customerId: "$_id", total: 1 })
    ranking.total = 1
    const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
    const commandStart = commands.length
    try {
      await expect(ranked.toArray()).resolves.toStrictEqual([
        { customerId: "c1", total: 110 },
        { customerId: "c2", total: 65 },
      ])
      expect(aggregate.mock.calls[0]?.[0]).toStrictEqual([
        { $match: { status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
        {
          $sort: new Map([
            ["total", -1],
            ["_id", 1],
          ]),
        },
        { $limit: 10 },
        { $project: { _id: 0, customerId: "$_id", total: 1 } },
      ])
      const command = commands
        .slice(commandStart)
        .find((event) => event.commandName === "aggregate" && event.command.aggregate === name)
      expect(command?.command.pipeline).toStrictEqual([
        { $match: { status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
        {
          $sort: new Map([
            ["total", -1],
            ["_id", 1],
          ]),
        },
        { $limit: 10 },
        { $project: { _id: 0, customerId: "$_id", total: 1 } },
      ])
    } finally {
      aggregate.mockRestore()
      await session.endSession()
    }
  })

  it("uses the customer key to order tied totals", async () => {
    const name = `ranked_branch_ties_${new api.ObjectId().toHexString()}`
    const definition = api.collection(name, {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]),
    })
    await first.collection(name).insertMany([
      { _id: new api.ObjectId(), customer_id: "c3", amount: 65, status: "paid" },
      { _id: new api.ObjectId(), customer_id: "c2", amount: 65, status: "paid" },
    ])
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const tiedTotals = bound
      .aggregate()
      .match({ status: "paid" })
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
      .sort({ total: -1, _id: 1 })
    await expect(tiedTotals.toArray()).resolves.toStrictEqual([
      { _id: "c2", total: 65 },
      { _id: "c3", total: 65 },
    ])
  })

  it("keeps independent branches and source results stable over six executions", async () => {
    const { session, bound } = await seedRankedBranches()
    const filter = { status: "paid" }
    const group = { _id: "$customerId", total: { $sum: "$amount" } }
    const totals = bound.aggregate({ session }).match(filter).group(group)
    filter.status = "open"
    group.total = { $sum: "$customerId" }
    const qualifying = totals.match({ total: { $gte: 100 } })
    const ranking = { total: -1, _id: 1 }
    const ranked = totals.sort(ranking).limit(10).project({ _id: 0, customerId: "$_id", total: 1 })
    ranking.total = 1
    const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
    try {
      await expect(qualifying.toArray()).resolves.toStrictEqual([{ _id: "c1", total: 110 }])
      const rankedAsyncRows = []
      for await (const row of ranked) rankedAsyncRows.push(row)
      expect(rankedAsyncRows).toStrictEqual([
        { customerId: "c1", total: 110 },
        { customerId: "c2", total: 65 },
      ])
      const sourceRows = await totals.toArray()
      expect(sourceRows).toHaveLength(2)
      expect(sourceRows).toEqual(
        expect.arrayContaining([
          { _id: "c1", total: 110 },
          { _id: "c2", total: 65 },
        ]),
      )
      const repeatedSourceRows = []
      for await (const row of totals) repeatedSourceRows.push(row)
      expect(repeatedSourceRows).toHaveLength(2)
      expect(repeatedSourceRows).toEqual(expect.arrayContaining(sourceRows))
      await expect(ranked.toArray()).resolves.toStrictEqual(rankedAsyncRows)
      const qualifyingAsyncRows = []
      for await (const row of qualifying) qualifyingAsyncRows.push(row)
      expect(qualifyingAsyncRows).toStrictEqual([{ _id: "c1", total: 110 }])
      expect(new Set(aggregate.mock.results.map(({ value }) => value)).size).toBe(6)
      expect(aggregate.mock.calls.every((call) => call[1]?.session === session)).toBe(true)
    } finally {
      aggregate.mockRestore()
      await session.endSession()
    }
  })

  it("sorts a skipped page by its projected alias", async () => {
    const { name, session, totals } = await seedRankedBranches()
    const page = totals
      .sort({ total: -1, _id: 1 })
      .skip(1)
      .limit(10)
      .project({ _id: 0, customerId: "$_id", total: 1 })
      .sort({ customerId: 1 })
    const commandStart = commands.length
    try {
      await expect(page.toArray()).resolves.toStrictEqual([{ customerId: "c2", total: 65 }])
      const command = commands
        .slice(commandStart)
        .find((event) => event.commandName === "aggregate" && event.command.aggregate === name)
      expect(command?.command.pipeline.slice(-5)).toStrictEqual([
        {
          $sort: new Map([
            ["total", -1],
            ["_id", 1],
          ]),
        },
        { $skip: 1 },
        { $limit: 10 },
        { $project: { _id: 0, customerId: "$_id", total: 1 } },
        { $sort: new Map([["customerId", 1]]) },
      ])
    } finally {
      await session.endSession()
    }
  })

  it("rejects invalid sort and paging inputs before driver calls", async () => {
    const name = `ranked_branch_width_${new api.ObjectId().toHexString()}`
    const fields = Object.fromEntries(
      Array.from({ length: 32 }, (_, index) => [`field${index}`, api.number()]),
    )
    const values = Object.fromEntries(
      Array.from({ length: 32 }, (_, index) => [`field${index}`, index]),
    )
    const definition = api.collection(name, { id: api.objectId("_id"), ...fields })
    await first.collection(name).insertOne({ _id: new api.ObjectId(), ...values })
    const bound = api.mongoshape(first, { schema: { values: definition } }).values
    const aggregate = vi.spyOn(api.Collection.prototype, "aggregate")
    const wideSort = Object.fromEntries(
      Array.from({ length: 32 }, (_, index) => [`field${index}`, index % 2 === 0 ? 1 : -1]),
    )
    try {
      await expect(bound.aggregate().sort(wideSort).limit(1).toArray()).resolves.toHaveLength(1)
      const callsBeforeInvalid = aggregate.mock.calls.length
      const tooWideSort = { id: 1, ...wideSort }
      expect(() => bound.aggregate().sort(tooWideSort)).toThrow(api.MongoShapeValidationError)
      const totals = bound.aggregate().group({ _id: null, total: { $sum: "$field0" } })
      expect(() => totals.sort({})).toThrow(api.MongoShapeValidationError)
      expect(() => totals.sort({ missing: 1 })).toThrow(api.MongoShapeValidationError)
      expect(() => totals.sort({ total: 0 })).toThrow(api.MongoShapeValidationError)
      expect(() => totals.skip(-1)).toThrow(api.MongoShapeValidationError)
      expect(() => totals.skip(Number.MAX_SAFE_INTEGER + 1)).toThrow(api.MongoShapeValidationError)
      expect(() => totals.limit(0)).toThrow(api.MongoShapeValidationError)
      expect(() => totals.limit(1.5)).toThrow(api.MongoShapeValidationError)
      expect(() => totals.limit(Number.MAX_SAFE_INTEGER + 1)).toThrow(api.MongoShapeValidationError)
      expect(aggregate.mock.calls).toHaveLength(callsBeforeInvalid)
    } finally {
      aggregate.mockRestore()
    }
  })

  it("preserves mapped sort priority when stored names look like integer keys", async () => {
    const definition = api.collection("ranked_integer_sort", {
      id: api.objectId("_id"),
      first: api.string("z"),
      second: api.string("1"),
    })
    await first.collection("ranked_integer_sort").insertMany([
      { _id: new api.ObjectId(), z: "a", 1: "z" },
      { _id: new api.ObjectId(), z: "b", 1: "a" },
    ])
    const bound = api.mongoshape(first, { schema: { values: definition } }).values
    const commandStart = commands.length

    await expect(
      bound.aggregate().sort({ first: 1, second: 1 }).project({ id: 0 }).toArray(),
    ).resolves.toStrictEqual([
      { first: "a", second: "z" },
      { first: "b", second: "a" },
    ])

    const command = commands
      .slice(commandStart)
      .find(
        (event) =>
          event.commandName === "aggregate" && event.command.aggregate === "ranked_integer_sort",
      )
    expect([
      ...(command?.command.pipeline.find((stage) => stage.$sort)?.$sort.keys() ?? []),
    ]).toStrictEqual(["z", "1"])
  })

  it("maps nested source paths when sorting an aggregate", async () => {
    const name = `ranked_branch_nested_sort_${new api.ObjectId().toHexString()}`
    const definition = api.collection(name, {
      id: api.objectId("_id"),
      shipping: api.object("shipping_address", {
        postalCode: api.string("postal_code"),
      }),
    })
    await first.collection(name).insertOne({
      _id: new api.ObjectId(),
      shipping_address: { postal_code: "10558" },
    })
    const bound = api.mongoshape(first, { schema: { values: definition } }).values
    const commandStart = commands.length

    await bound.aggregate().sort({ "shipping.postalCode": 1 }).toArray()

    const command = commands
      .slice(commandStart)
      .find((event) => event.commandName === "aggregate" && event.command.aggregate === name)
    expect(command?.command.pipeline).toContainEqual({
      $sort: new Map([["shipping_address.postal_code", 1]]),
    })
  })

  it("applies repeated paging stages without adding a sort", async () => {
    const definition = api.collection("ranked_unsorted_paging", {
      id: api.objectId("_id"),
      label: api.string(),
    })
    await first.collection("ranked_unsorted_paging").insertMany([
      { _id: new api.ObjectId(), label: "a" },
      { _id: new api.ObjectId(), label: "b" },
      { _id: new api.ObjectId(), label: "c" },
    ])
    const bound = api.mongoshape(first, { schema: { values: definition } }).values
    const query = bound.aggregate().skip(0).skip(1).limit(3).limit(1)

    await expect(query.toArray()).resolves.toHaveLength(1)

    const command = commands
      .slice()
      .find(
        (event) =>
          event.commandName === "aggregate" && event.command.aggregate === "ranked_unsorted_paging",
      )
    expect(command?.command.pipeline.slice(-4)).toStrictEqual([
      { $skip: 0 },
      { $skip: 1 },
      { $limit: 3 },
      { $limit: 1 },
    ])
    expect(command?.command.pipeline.some((stage) => stage.$sort)).toBe(false)
  })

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
    await expect(
      bound.aggregate().project({ id: 0, embedded: 1 }).toArray(),
    ).resolves.toStrictEqual([{ embedded: { _id: "inner", label: "child" } }])
    const prototypeAliasRows = await bound
      .aggregate()
      .project({ id: 0, ["__proto__"]: "$label" })
      .toArray()
    expect(prototypeAliasRows).toStrictEqual([{ ["__proto__"]: "kept" }])
    expect(Object.hasOwn(prototypeAliasRows[0], "__proto__")).toBe(true)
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
    await expect(matched.group({ _id: "$_id" }).toArray()).resolves.toStrictEqual([
      { _id: "old-id" },
    ])
    expect(aggregate.mock.calls.at(-1)?.[0]).toStrictEqual([
      { $project: { _id: 0 } },
      { $project: { legacy: 1 } },
      { $match: { legacy: "old-id" } },
      { $group: { _id: "$legacy" } },
    ])

    aggregate.mockClear()
    expect(() => bound.aggregate().project({ _id: "$amount" })).toThrow(
      expect.objectContaining({ path: "project._id", reason: "invalidOutputAlias" }),
    )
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
    const mutableProjection = { id: 0, destination: "$shipping" }
    const capturedProjection = bound.aggregate().project(mutableProjection)
    mutableProjection.destination = "$tags"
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
        .project({ id: 0, destination: "$shipping", postal: "$destination.postalCode" }),
    ).toThrow(api.MongoShapeValidationError)
    expect(() => bound.aggregate().project({ shipping: 1, shipping_address: "$shipping" })).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() => bound.aggregate().project({ shipping: 1, "shipping.postalCode": 1 })).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() => bound.aggregate().project({ shipping: 1, amount: 0 })).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() => bound.aggregate().project({ shipping: 2 })).toThrow(api.MongoShapeValidationError)
    expect(() => bound.aggregate().project({ ["$destination"]: "$shipping" })).toThrow(
      api.MongoShapeValidationError,
    )
    const overlappingBranch = (overlap) =>
      overlap ? { id: 0, shipping: 1, "shipping.postalCode": 1 } : { id: 0, shipping: 1 }
    expect(() => bound.aggregate().project(overlappingBranch(true))).toThrow(
      api.MongoShapeValidationError,
    )
    expect(aggregate).not.toHaveBeenCalled()
  })

  it("validates the actual row against a copied nested projection branch", async () => {
    const definition = api.collection("malformed_pipeline_copy", {
      id: api.objectId("_id"),
      shipping: api
        .object("shipping_address", { postalCode: api.string("postal_code") })
        .optional(),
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
      .mockReturnValue({ next, close })
    const selectAtRuntime = (field) =>
      field === "customerName" ? { id: 0, customerName: 1 } : { id: 0, amount: 1 }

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

  it("regroups scalar keys and validates sum and count accumulators", async () => {
    const definition = api.collection("group_key_accumulator_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id").optional(),
      reference: api.objectId("reference_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number().nullable().optional(),
      tags: api.array(api.string()),
      shipping: api
        .object("shipping_address", { postalCode: api.string("postal_code").nullable() })
        .nullable()
        .optional(),
    })
    const native = first.collection("group_key_accumulator_orders")
    const sharedReference = new api.ObjectId()
    await native.insertMany([
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        reference_id: sharedReference,
        status: "paid",
        amount: 65,
        shipping_address: { postal_code: "10558" },
      },
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        reference_id: sharedReference,
        status: "paid",
        amount: "45",
        shipping_address: { postal_code: null },
      },
      {
        _id: new api.ObjectId(),
        customer_id: "c2",
        reference_id: sharedReference,
        status: "open",
        shipping_address: null,
      },
      { _id: new api.ObjectId(), reference_id: sharedReference, status: "open", amount: null },
    ])
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    try {
      const byCustomer = await bound
        .aggregate()
        .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
        .toArray()
      expect(byCustomer).toHaveLength(3)
      expect(byCustomer).toEqual(
        expect.arrayContaining([
          { _id: "c1", total: 65, count: 2 },
          { _id: "c2", total: 0, count: 1 },
          { _id: null, total: 0, count: 1 },
        ]),
      )
      expect(
        await bound
          .aggregate()
          .group({ _id: "$reference", rows: { $count: {} } })
          .toArray(),
      ).toStrictEqual([{ _id: sharedReference, rows: 4 }])
      const byStatus = await bound
        .aggregate()
        .group({ _id: "$status", rows: { $count: {} } })
        .toArray()
      expect(byStatus).toEqual(
        expect.arrayContaining([
          { _id: "open", rows: 2 },
          { _id: "paid", rows: 2 },
        ]),
      )
      const keysOnly = await bound.aggregate().group({ _id: "$customerId" }).toArray()
      expect(keysOnly).toHaveLength(3)
      expect(keysOnly).toEqual(
        expect.arrayContaining([{ _id: "c1" }, { _id: "c2" }, { _id: null }]),
      )

      const oneGroup = await bound
        .aggregate()
        .group({ _id: null, sum: { $sum: "$amount" }, customers: { $count: {} } })
        .toArray()
      expect(oneGroup).toStrictEqual([{ _id: null, sum: 65, customers: 4 }])
      const regrouped = await bound
        .aggregate()
        .group({ _id: "$customerId", total: { $sum: "$amount" } })
        .group({ _id: "$_id", total: { $sum: "$total" }, customers: { $count: {} } })
        .toArray()
      expect(regrouped).toHaveLength(3)
      expect(regrouped).toEqual(
        expect.arrayContaining([
          { _id: "c1", total: 65, customers: 1 },
          { _id: "c2", total: 0, customers: 1 },
          { _id: null, total: 0, customers: 1 },
        ]),
      )
      expect(
        await bound
          .aggregate()
          .match({ amount: { $gte: 500 } })
          .group({ _id: null })
          .toArray(),
      ).toStrictEqual([])
      expect(
        await bound
          .aggregate()
          .match({ id: { $exists: false } })
          .group({ _id: null })
          .toArray(),
      ).toStrictEqual([])

      const postalCodes = await bound
        .aggregate()
        .group({ _id: "$shipping.postalCode", rows: { $count: {} } })
        .toArray()
      expect(postalCodes).toHaveLength(2)
      expect(postalCodes).toEqual(
        expect.arrayContaining([
          { _id: "10558", rows: 1 },
          { _id: null, rows: 3 },
        ]),
      )
    } finally {
      await native.drop()
    }
  })

  it("groups by mapped named scalar components", async () => {
    const name = `named_group_keys_${new api.ObjectId().toHexString()}`
    const definition = api.collection(name, {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.oneOf(["open", "paid"]),
      placedAt: api.date("placed_at"),
    })
    const native = first.collection(name)
    const orders = [
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        amount: 65,
        status: "paid",
        placed_at: new Date("2026-01-01T00:00:00.000Z"),
      },
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        amount: 45,
        status: "paid",
        placed_at: new Date("2026-01-02T00:00:00.000Z"),
      },
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        amount: 10,
        status: "open",
        placed_at: new Date("2026-01-03T00:00:00.000Z"),
      },
      {
        _id: new api.ObjectId(),
        customer_id: "c2",
        amount: 65,
        status: "paid",
        placed_at: new Date("2026-01-04T00:00:00.000Z"),
      },
    ]
    await native.insertMany(orders)
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    try {
      const grouped = bound.aggregate().group({
        _id: { customer: "$customerId", state: "$status" },
        total: { $sum: "$amount" },
        orders: { $count: {} },
      })
      const rows = (await grouped.toArray()).sort((a, b) =>
        `${a._id.customer}:${a._id.state}`.localeCompare(`${b._id.customer}:${b._id.state}`),
      )
      expect(rows).toStrictEqual([
        { _id: { customer: "c1", state: "open" }, total: 10, orders: 1 },
        { _id: { customer: "c1", state: "paid" }, total: 110, orders: 2 },
        { _id: { customer: "c2", state: "paid" }, total: 65, orders: 1 },
      ])
      expect(
        await native
          .aggregate([
            {
              $group: {
                _id: { customer: "$customer_id", state: "$status" },
                total: { $sum: "$amount" },
                orders: { $sum: 1 },
              },
            },
            { $sort: { "_id.customer": 1, "_id.state": 1 } },
          ])
          .toArray(),
      ).toStrictEqual([
        { _id: { customer: "c1", state: "open" }, total: 10, orders: 1 },
        { _id: { customer: "c1", state: "paid" }, total: 110, orders: 2 },
        { _id: { customer: "c2", state: "paid" }, total: 65, orders: 1 },
      ])
      const projectedPaid = grouped
        .match({ "_id.state": "paid" })
        .sort({ "_id.customer": 1 })
        .project({ _id: 0, customerId: "$_id.customer", total: 1 })
      expect(await projectedPaid.toArray()).toStrictEqual([
        { customerId: "c1", total: 110 },
        { customerId: "c2", total: 65 },
      ])
      expect(
        await grouped
          .project({ _id: 0, key: "$_id" })
          .match({ "key.state": "paid" })
          .sort({ "key.customer": 1 })
          .toArray(),
      ).toStrictEqual([
        { key: { customer: "c1", state: "paid" } },
        { key: { customer: "c2", state: "paid" } },
      ])
      expect(
        await grouped
          .group({ _id: "$_id.state", total: { $sum: "$total" } })
          .sort({ _id: 1 })
          .toArray(),
      ).toStrictEqual([
        { _id: "open", total: 10 },
        { _id: "paid", total: 175 },
      ])
      expect(() => grouped.sort({ _id: 1 })).toThrow(api.MongoShapeValidationError)
      expect(() => grouped.match({ "_id.customer_id": "c1" })).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() => grouped.match({ "_id.state": "pending" })).toThrow(api.MongoShapeValidationError)
      const iteratedProjected = []
      for await (const row of projectedPaid) iteratedProjected.push(row)
      expect(iteratedProjected).toStrictEqual([
        { customerId: "c1", total: 110 },
        { customerId: "c2", total: 65 },
      ])
      expect(
        await native
          .aggregate([
            {
              $group: {
                _id: { customer: "$customer_id", state: "$status" },
                total: { $sum: "$amount" },
              },
            },
          ])
          .toArray(),
      ).toHaveLength(3)
      const bsonRows = await bound
        .aggregate()
        .group({ _id: { key: "$id", when: "$placedAt" }, orders: { $count: {} } })
        .toArray()
      expect(bsonRows).toHaveLength(4)
      for (const order of orders) {
        expect(bsonRows).toContainEqual({
          _id: { key: order._id, when: order.placed_at },
          orders: 1,
        })
      }
      expect(bsonRows.every((row) => row._id.key instanceof api.ObjectId)).toBe(true)
      expect(bsonRows.every((row) => row._id.when instanceof Date)).toBe(true)
      expect(
        (
          await bound
            .aggregate()
            .group({ _id: { customer: "$customerId" }, orders: { $count: {} } })
            .toArray()
        ).sort((a, b) => a._id.customer.localeCompare(b._id.customer)),
      ).toStrictEqual([
        { _id: { customer: "c1" }, orders: 3 },
        { _id: { customer: "c2" }, orders: 1 },
      ])
      expect(
        (
          await bound
            .aggregate()
            .group({
              _id: { customer: "$customerId" },
              customer: { $sum: "$amount" },
            })
            .toArray()
        ).sort((a, b) => a._id.customer.localeCompare(b._id.customer)),
      ).toStrictEqual([
        { _id: { customer: "c1" }, customer: 120 },
        { _id: { customer: "c2" }, customer: 65 },
      ])
      const prototypeRows = await bound
        .aggregate()
        .group({ _id: { ["__proto__"]: "$customerId" }, orders: { $count: {} } })
        .toArray()
      expect(prototypeRows.every((row) => Object.hasOwn(row._id, "__proto__"))).toBe(true)
      expect(
        await bound
          .aggregate()
          .match({ amount: { $gt: 1000 } })
          .group({ _id: { customer: "$customerId", state: "$status" }, orders: { $count: {} } })
          .toArray(),
      ).toStrictEqual([])
      const session = client.startSession()
      const aggregateBoundary = vi.spyOn(api.Collection.prototype, "aggregate")
      try {
        await bound
          .aggregate({ session })
          .group({ _id: { customer: "$customerId", state: "$status" }, total: { $sum: "$amount" } })
          .toArray()
        expect(aggregateBoundary.mock.calls.at(-1)?.[1]?.session).toBe(session)
      } finally {
        await session.endSession()
      }

      await native.insertOne({
        _id: new api.ObjectId(),
        amount: 5,
        status: "open",
        placed_at: new Date("2026-01-05T00:00:00.000Z"),
      })
      const retainedComponentError = await validationError(
        bound
          .aggregate()
          .group({ _id: { customer: "$customerId", state: "$status" }, total: { $sum: "$amount" } })
          .toArray(),
      )
      expect(retainedComponentError).toMatchObject({
        operation: "aggregate",
        phase: "result",
        path: "_id.customer",
        reason: "missingField",
      })
      const droppedComponentTotals = await bound
        .aggregate()
        .group({ _id: { state: "$status" }, total: { $sum: "$amount" } })
        .sort({ "_id.state": 1 })
        .toArray()
      const independentTotals = await native
        .aggregate([
          { $group: { _id: { state: "$status" }, total: { $sum: "$amount" } } },
          { $sort: { "_id.state": 1 } },
        ])
        .toArray()
      expect(droppedComponentTotals).toStrictEqual([
        { _id: { state: "open" }, total: 15 },
        { _id: { state: "paid" }, total: 175 },
      ])
      expect(droppedComponentTotals).toStrictEqual(independentTotals)
      await expect(
        (async () => {
          for await (const _row of bound
            .aggregate()
            .group({ _id: { customer: "$customerId" }, orders: { $count: {} } })) {
            // consume every row
          }
        })(),
      ).rejects.toMatchObject({ path: "_id.customer", phase: "result" })
    } finally {
      await native.drop()
    }
  })

  it("rejects malformed group keys and accumulators before the driver call", async () => {
    const definition = api.collection("invalid_group_inputs", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      amount: api.number(),
      status: api.string(),
      tags: api.array(api.string()),
      shipping: api.object({ postalCode: api.string("postal_code") }),
    })
    const native = first.collection("invalid_group_inputs")
    const bound = api.mongoshape(first, { schema: { orders: definition } }).orders
    const aggregateBoundary = vi.spyOn(api.Collection.prototype, "aggregate")
    try {
      let returnedInvalidKey = false
      aggregateBoundary.mockImplementationOnce(() => ({
        async next() {
          if (returnedInvalidKey) return null
          returnedInvalidKey = true
          return { _id: "not-null" }
        },
        async close() {},
      }))
      const invalidLiteralNull = await validationError(
        bound.aggregate().group({ _id: null }).toArray(),
      )
      expect(invalidLiteralNull).toMatchObject({
        operation: "aggregate",
        phase: "result",
        path: "_id",
        expected: "oneOf",
        actual: "string",
      })
      const callsBeforeInvalid = aggregateBoundary.mock.calls.length
      expect(() => bound.aggregate().group({ _id: "$shipping", rows: { $count: {} } })).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() => bound.aggregate().group({ _id: "$tags", rows: { $count: {} } })).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() =>
        bound.aggregate().group({ _id: { $literal: "c1" }, rows: { $count: {} } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() => bound.aggregate().group({ _id: {} })).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.aggregate().group({ _id: { customer: { $toLower: "$customerId" } } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() => bound.aggregate().group({ _id: { customer: "$missing" } })).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() => bound.aggregate().group({ _id: { _id: "$customerId" } })).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() =>
        bound.aggregate().group({
          _id: Object.defineProperty({}, "customer", {
            get() {
              throw new Error("must not run")
            },
          }),
        }),
      ).toThrow(api.MongoShapeValidationError)
      const symbolKey = { customer: "$customerId", [Symbol("hidden")]: "$status" }
      expect(() => bound.aggregate().group({ _id: symbolKey })).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", rows: { $count: { extra: true } } }),
      ).toThrow(api.MongoShapeValidationError)
      for (const accumulator of [null, [], 5, "count"]) {
        expect(() => bound.aggregate().group({ _id: "$customerId", rows: accumulator })).toThrow(
          api.MongoShapeValidationError,
        )
      }
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", rows: { $average: "$amount" } }),
      ).toThrow(
        expect.objectContaining({
          reason: "invalidAccumulator",
          expected: "$min, $max, $avg, $sum or $count",
        }),
      )
      for (const count of [null, [], 5, "count", { extra: true }]) {
        expect(() =>
          bound.aggregate().group({ _id: "$customerId", rows: { $count: count } }),
        ).toThrow(api.MongoShapeValidationError)
      }
      for (const alias of ["$bad", "a.b"]) {
        expect(() =>
          bound.aggregate().group({ _id: "$customerId", [alias]: { $count: {} } }),
        ).toThrow(api.MongoShapeValidationError)
      }
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", rows: { $sum: "$status" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(aggregateBoundary).toHaveBeenCalledTimes(callsBeforeInvalid)

      const componentKey = { customer: "$customerId" }
      const captured = bound.aggregate().group({ _id: componentKey })
      componentKey.customer = "$status"
      aggregateBoundary.mockImplementationOnce(() => ({
        async next() {
          return null
        },
        async close() {},
      }))
      await expect(captured.toArray()).resolves.toStrictEqual([])
      expect(aggregateBoundary.mock.calls.at(-1)?.[0]).toStrictEqual([
        { $group: { _id: { customer: "$customer_id" } } },
      ])
    } finally {
      aggregateBoundary.mockRestore()
      await native.drop().catch(() => undefined)
    }
  })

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
      expect(rows[0].latest).toBeInstanceOf(Date)
      expect(rows[0].lowDecimal).toBeInstanceOf(api.Decimal128)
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
        bound.aggregate().group({ _id: "$customerId", low: { $min: "$missing" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() => bound.aggregate().group({ _id: "$customerId", low: { $min: 42 } })).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", low: { $min: "$amount", extra: true } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", low: { $min: "$amount", $max: "$amount" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", low: { $min: "$status" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", low: { $max: "$details" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.aggregate().group({ _id: "$customerId", low: { $maximum: "$amount" } }),
      ).toThrow(expect.objectContaining({ expected: "$min, $max, $avg, $sum or $count" }))
      const cursorFor = (row) => {
        let returned = false
        return {
          async next() {
            if (returned) return null
            returned = true
            return row
          },
          async close() {},
        }
      }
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
      expect(rows.find((row) => row._id === "paid").decimalMean.toString()).toBe("2.00")
      expect(rows.find((row) => row._id === "paid").optionalMean.toString()).toBe("5.00")
      expect(rows.find((row) => row._id === "paid").decimalMean).toBeInstanceOf(api.Decimal128)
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
      expect(() => bound.aggregate().group({ _id: null, mean: { $avg: "$placedAt" } })).toThrow(
        api.MongoShapeValidationError,
      )
      for (const accumulator of [
        { $avg: "$amount", extra: true },
        { $avg: "$amount", $sum: "$amount" },
        { $average: "$amount" },
      ])
        expect(() => bound.aggregate().group({ _id: null, mean: accumulator })).toThrow(
          api.MongoShapeValidationError,
        )

      const cursorFor = (row) => {
        let returned = false
        return {
          async next() {
            if (returned) return null
            returned = true
            return row
          },
          async close() {},
        }
      }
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
    const cursorFor = (row) => {
      let returned = false
      return {
        async next() {
          if (returned) return null
          returned = true
          return row
        },
        async close() {},
      }
    }
    const aggregateBoundary = vi.spyOn(api.Collection.prototype, "aggregate")
    try {
      expect(
        await decimalBound
          .aggregate()
          .group({ _id: null, total: { $sum: "$amount" } })
          .toArray(),
      ).toStrictEqual([{ _id: null, total: api.Decimal128.fromString("1.25") }])
      expect(() =>
        decimalBound.aggregate().group({ _id: null, total: { $sum: "$optionalAmount" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        decimalBound.aggregate().group({ _id: null, total: { $sum: "$details.amount" } }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        decimalBound
          .aggregate()
          .group({ _id: "$maybeAmount" })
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

  it("propagates the original driver error", async () => {
    const error = new Error("driver failure")
    findOne.mockRejectedValueOnce(error)
    await expect(bind(first).findOne({ id })).rejects.toBe(error)
  })
})

describe("unwind aggregate rows", () => {
  let client, database
  beforeAll(async () => {
    client = new api.MongoClient(process.env.MONGODB_URI)
    await client.connect()
    database = client.db(`mongoshape_unwind_${new api.ObjectId().toHexString()}`)
  }, 30_000)
  afterAll(async () => {
    try {
      await database?.dropDatabase()
    } finally {
      await client?.close()
    }
  })

  it("maps the array field and validates each emitted element row", async () => {
    const definition = api.collection("unwind_orders", {
      id: api.objectId("_id"),
      status: api.oneOf(["open", "paid"]),
      tags: api
        .array(api.oneOf(["sale", "vip"]).nullable())
        .nullable()
        .optional(),
      addresses: api
        .array("address_list", api.object({ postalCode: api.string("postal_code") }))
        .optional(),
      groups: api.array(api.array(api.string())).optional(),
    })
    const native = database.collection("unwind_orders")
    const capturedPipelines = []
    const nativeAggregate = api.Collection.prototype.aggregate
    const aggregateSpy = vi
      .spyOn(api.Collection.prototype, "aggregate")
      .mockImplementation(function (pipeline, ...args) {
        capturedPipelines.push(pipeline)
        return nativeAggregate.call(this, pipeline, ...args)
      })
    const bound = api.mongoshape(database, { schema: { orders: definition } }).orders
    const ids = Array.from({ length: 6 }, () => new api.ObjectId())
    await native.insertMany([
      { _id: ids[0], status: "paid", tags: ["sale", "sale"] },
      { _id: ids[1], status: "paid", tags: ["vip"] },
      { _id: ids[2], status: "paid", tags: [null] },
      { _id: ids[3], status: "paid", tags: [] },
      { _id: ids[4], status: "paid" },
      { _id: ids[5], status: "open", tags: ["sale"] },
      { _id: new api.ObjectId(), status: "paid", tags: null },
    ])

    const base = bound.aggregate().match({ status: "paid" })
    expect(() => bound.aggregate().unwind("$status")).toThrow(api.MongoShapeValidationError)
    expect(() => bound.aggregate().unwind("$tags.0")).toThrow(api.MongoShapeValidationError)
    expect(() => bound.aggregate().unwind("$groups")).toThrow(api.MongoShapeValidationError)
    expect(aggregateSpy).not.toHaveBeenCalled()
    const occurrences = base.unwind("$tags")
    const rows = await occurrences.toArray()
    expect(rows).toHaveLength(4)
    expect(rows.map((row) => row.tags).sort()).toStrictEqual([null, "sale", "sale", "vip"])
    const nativeRows = await native
      .aggregate([{ $match: { status: "paid" } }, { $unwind: "$tags" }])
      .toArray()
    expect(rows).toStrictEqual(nativeRows.map(({ _id, ...row }) => ({ id: _id, ...row })))
    const preserved = base.unwind("$tags", { preserveNullAndEmptyArrays: true })
    const preservedRows = await preserved.toArray()
    expect(
      await base.unwind("$tags", { preserveNullAndEmptyArrays: false }).toArray(),
    ).toStrictEqual(rows)
    const makePreserveFlag = () => true
    expect(
      await base.unwind("$tags", { preserveNullAndEmptyArrays: makePreserveFlag() }).toArray(),
    ).toStrictEqual(preservedRows)
    expect(preservedRows).toHaveLength(7)
    expect(preservedRows.filter((row) => row.tags === null)).toHaveLength(2)
    expect(preservedRows.filter((row) => !Object.hasOwn(row, "tags"))).toHaveLength(2)
    const nativePreserved = await native
      .aggregate([
        { $match: { status: "paid" } },
        { $unwind: { path: "$tags", preserveNullAndEmptyArrays: true } },
      ])
      .toArray()
    expect(preservedRows).toStrictEqual(
      nativePreserved.map(({ _id, ...row }) => ({ id: _id, ...row })),
    )
    expect(
      await preserved
        .project({ id: 1, tags: 1 })
        .match({ tags: null })
        .group({ _id: "$tags", rows: { $count: {} } })
        .toArray(),
    ).toStrictEqual([{ _id: null, rows: 4 }])
    const noPreservedInput = await bound
      .aggregate()
      .match({ id: new api.ObjectId() })
      .unwind("$tags", { preserveNullAndEmptyArrays: true })
      .toArray()
    expect(noPreservedInput).toStrictEqual([])
    const mutableOptions = { preserveNullAndEmptyArrays: true }
    const capturedPreservation = base.unwind("$tags", mutableOptions)
    mutableOptions.preserveNullAndEmptyArrays = false
    expect(await capturedPreservation.toArray()).toStrictEqual(preservedRows)
    expect(() => base.unwind("$tags", { preserveNullAndEmptyArrays: undefined })).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() => base.unwind("$tags", { preserveNullAndEmptyArrays: 1 })).toThrow(
      api.MongoShapeValidationError,
    )
    expect(() => base.unwind("$tags", { preserveNullAndEmptyArrays: true, extra: true })).toThrow(
      api.MongoShapeValidationError,
    )
    const hiddenExtraOptions = { preserveNullAndEmptyArrays: true }
    Object.defineProperty(hiddenExtraOptions, "extra", { value: true })
    expect(() => base.unwind("$tags", hiddenExtraOptions)).toThrow(api.MongoShapeValidationError)
    const accessorOptions = {}
    Object.defineProperty(accessorOptions, "preserveNullAndEmptyArrays", {
      get() {
        throw new Error("must not invoke option getters")
      },
    })
    expect(() => base.unwind("$tags", accessorOptions)).toThrow(api.MongoShapeValidationError)
    const emptyJoinDefinition = api.collection("unwind_empty_join_orders", {
      id: api.objectId("_id"),
      matches: api.array(api.object({ label: api.string() })),
    })
    const emptyJoinNative = database.collection("unwind_empty_join_orders")
    const emptyJoinId = new api.ObjectId()
    await emptyJoinNative.insertOne({ _id: emptyJoinId, matches: [] })
    const emptyJoinBound = api.mongoshape(database, {
      schema: { orders: emptyJoinDefinition },
    }).orders
    expect(
      await emptyJoinBound
        .aggregate()
        .unwind("$matches", { preserveNullAndEmptyArrays: true })
        .toArray(),
    ).toStrictEqual(
      await emptyJoinNative
        .aggregate([{ $unwind: { path: "$matches", preserveNullAndEmptyArrays: true } }])
        .map(({ _id, ...row }) => ({ id: _id, ...row }))
        .toArray(),
    )
    expect(
      await emptyJoinBound
        .aggregate()
        .unwind("$matches", { preserveNullAndEmptyArrays: true })
        .toArray(),
    ).toStrictEqual([{ id: emptyJoinId }])
    expect(await occurrences.toArray()).toStrictEqual(rows)
    const iterated = []
    for await (const row of occurrences) iterated.push(row)
    expect(iterated).toStrictEqual(rows)
    expect(await base.toArray()).toHaveLength(6)
    expect((await base.toArray()).find((row) => row.id.equals(ids[0])).tags).toStrictEqual([
      "sale",
      "sale",
    ])
    const groupedOccurrences = await base
      .unwind("$tags")
      .group({ _id: "$tags", rows: { $count: {} } })
      .toArray()
    expect(groupedOccurrences).toEqual(
      expect.arrayContaining([
        { _id: null, rows: 1 },
        { _id: "sale", rows: 2 },
        { _id: "vip", rows: 1 },
      ]),
    )
    const session = client.startSession()
    try {
      await expect(
        bound.aggregate({ session }).unwind("$tags").limit(1).toArray(),
      ).resolves.toHaveLength(1)
    } finally {
      await session.endSession()
    }
    let earlyRows = 0
    for await (const _row of occurrences) {
      earlyRows += 1
      break
    }
    expect(earlyRows).toBe(1)

    const addressRows = await bound
      .aggregate()
      .unwind("$addresses")
      .match({ "addresses.postalCode": "10558" })
      .toArray()
    expect(addressRows).toStrictEqual([])
    expect(capturedPipelines).toContainEqual([
      { $unwind: "$address_list" },
      { $match: { "address_list.postal_code": "10558" } },
    ])

    await native.insertOne({
      _id: new api.ObjectId(),
      status: "paid",
      address_list: [{ postal_code: "10558" }],
    })
    const mappedAddresses = await bound.aggregate().unwind("$addresses").toArray()
    expect(mappedAddresses.at(-1)).toMatchObject({ addresses: { postalCode: "10558" } })
    const copiedAddresses = await bound
      .aggregate()
      .project({ id: 0, destinations: "$addresses" })
      .unwind("$destinations")
      .match({ "destinations.postalCode": "10558" })
      .toArray()
    expect(copiedAddresses).toContainEqual({ destinations: { postalCode: "10558" } })
    expect(capturedPipelines.at(-1)).toStrictEqual([
      { $project: { _id: 0, destinations: "$address_list" } },
      { $unwind: "$destinations" },
      { $match: { "destinations.postal_code": "10558" } },
    ])
    await native.insertOne({ _id: new api.ObjectId(), status: "paid", tags: "legacy" })
    await expect(bound.aggregate().unwind("$tags").toArray()).rejects.toMatchObject({
      operation: "aggregate",
      phase: "result",
      path: "tags",
    })
    await native.insertOne({
      _id: new api.ObjectId(),
      status: "paid",
      address_list: [{ postal_code: 10558 }],
    })
    await expect(bound.aggregate().unwind("$addresses").toArray()).rejects.toMatchObject({
      phase: "result",
      path: "addresses.postalCode",
      storedPath: "address_list.postal_code",
    })
    aggregateSpy.mockRestore()
  })

  it("keeps filters, both unwind modes, combined accumulators and guarded writes consistent", async () => {
    const definition = api.collection("combined_contract_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number(),
      labels: api.array(api.string().nullable()).nullable().optional(),
      requiredLabels: api.array("required_labels", api.string()),
      shipping: api
        .object("shipping_address", {
          postalCode: api.string("postal_code"),
          flags: api.array("flags", api.string()),
          addresses: api
            .array("address_list", api.object({ postalCode: api.string("postal_code") }))
            .optional(),
        })
        .optional(),
    })
    const native = database.collection("combined_contract_orders")
    const bound = api.mongoshape(database, { schema: { orders: definition } }).orders
    const ids = Array.from({ length: 5 }, () => new api.ObjectId())
    await native.insertMany([
      {
        _id: ids[0],
        customer_id: "c1",
        status: "paid",
        amount: 65,
        required_labels: [],
        shipping_address: { postal_code: "10558", flags: [] },
      },
      {
        _id: ids[1],
        customer_id: "c1",
        status: "paid",
        amount: 45,
        required_labels: ["paid", "paid"],
        shipping_address: {
          postal_code: "11527",
          flags: ["safe"],
          address_list: [{ postal_code: "10558" }],
        },
      },
      {
        _id: ids[2],
        customer_id: "c2",
        status: "open",
        amount: 10,
        required_labels: [],
        shipping_address: { postal_code: "10001", flags: [] },
        labels: null,
      },
      {
        _id: ids[3],
        customer_id: "c2",
        status: "open",
        amount: 20,
        required_labels: [],
        shipping_address: { postal_code: "10431", flags: [] },
        labels: [],
      },
      {
        _id: ids[4],
        customer_id: "c2",
        status: "open",
        amount: 30,
        required_labels: [],
        shipping_address: { postal_code: "10671", flags: [] },
        labels: [null, "sale", "sale"],
      },
      {
        _id: new api.ObjectId(),
        customer_id: "c2",
        status: "open",
        amount: 40,
        required_labels: [],
        shipping_address: { postal_code: "10777", flags: [] },
      },
    ])

    const nullableElement = await bound.find({ labels: { $contains: null } }).toArray()
    expect(nullableElement.map(({ id }) => id)).toStrictEqual([ids[4]])
    const labels = await bound.aggregate().unwind("$labels").toArray()
    expect(labels.map(({ id, labels: label }) => [id, label])).toStrictEqual([
      [ids[4], null],
      [ids[4], "sale"],
      [ids[4], "sale"],
    ])
    const preserved = await bound
      .aggregate()
      .unwind("$labels", { preserveNullAndEmptyArrays: true })
      .toArray()
    expect(
      preserved.filter(({ id }) => ids.slice(0, 4).some((candidate) => candidate.equals(id))),
    ).toHaveLength(4)
    expect(preserved.find(({ id }) => id.equals(ids[2]))).toMatchObject({
      id: ids[2],
      labels: null,
    })
    expect(preserved.find(({ id }) => id.equals(ids[3]))).toStrictEqual({
      id: ids[3],
      customerId: "c2",
      status: "open",
      amount: 20,
      requiredLabels: [],
      shipping: { postalCode: "10431", flags: [] },
    })

    const grouped = await bound
      .aggregate()
      .group({
        _id: { customer: "$customerId", state: "$status" },
        low: { $min: "$amount" },
        high: { $max: "$amount" },
        mean: { $avg: "$amount" },
        total: { $sum: "$amount" },
        orders: { $count: {} },
      })
      .toArray()
    expect(
      grouped.toSorted((left, right) => left._id.customer.localeCompare(right._id.customer)),
    ).toStrictEqual([
      {
        _id: { customer: "c1", state: "paid" },
        low: 45,
        high: 65,
        mean: 55,
        total: 110,
        orders: 2,
      },
      {
        _id: { customer: "c2", state: "open" },
        low: 10,
        high: 40,
        mean: 25,
        total: 100,
        orders: 4,
      },
    ])
    const regrouped = await bound
      .aggregate()
      .group({
        _id: { customer: "$customerId", state: "$status" },
        low: { $min: "$amount" },
        high: { $max: "$amount" },
        mean: { $avg: "$amount" },
        total: { $sum: "$amount" },
        orders: { $count: {} },
      })
      .project({ _id: 0, state: "$_id.state", total: 1, orders: 1 })
      .match({ state: "paid" })
      .group({ _id: "$state", total: { $sum: "$total" }, orders: { $sum: "$orders" } })
      .toArray()
    expect(regrouped).toStrictEqual([{ _id: "paid", total: 110, orders: 2 }])

    await expect(
      bound.updateOne({ id: ids[1] }, { $push: { requiredLabels: "paid" } }),
    ).resolves.toMatchObject({ matchedCount: 1, modifiedCount: 1 })
    await expect(
      bound.updateOne({ id: ids[1] }, { $addToSet: { requiredLabels: "paid" } }),
    ).resolves.toMatchObject({ matchedCount: 1, modifiedCount: 0 })
    await expect(
      bound.updateOne({ id: ids[1] }, { $addToSet: { requiredLabels: "expedite" } }),
    ).resolves.toMatchObject({ matchedCount: 1, modifiedCount: 1 })
    expect((await native.findOne({ _id: ids[1] })).required_labels.toSorted()).toStrictEqual([
      "expedite",
      "paid",
      "paid",
      "paid",
    ])
    expect(
      (await bound.find({ requiredLabels: { $contains: "expedite" } }).toArray()).map(
        ({ requiredLabels }) => requiredLabels.toSorted(),
      ),
    ).toStrictEqual([["expedite", "paid", "paid", "paid"]])
    expect(
      (await bound.aggregate().unwind("$requiredLabels").toArray())
        .filter(({ id }) => id.equals(ids[1]))
        .map(({ requiredLabels }) => requiredLabels)
        .toSorted(),
    ).toStrictEqual(["expedite", "paid", "paid", "paid"])
    expect(
      (
        await bound
          .aggregate()
          .unwind("$requiredLabels", { preserveNullAndEmptyArrays: true })
          .toArray()
      )
        .filter(({ id }) => id.equals(ids[1]))
        .map(({ requiredLabels }) => requiredLabels)
        .toSorted(),
    ).toStrictEqual(["expedite", "paid", "paid", "paid"])
    await expect(
      bound.updateOne({ id: ids[1] }, { $push: { labels: "x" } }),
    ).rejects.toBeInstanceOf(api.MongoShapeValidationError)

    const savedElementCondition = {
      "shipping.addresses": { $elemMatch: { postalCode: "10558" } },
    }
    const driverWrites = []
    const nativeUpdateOne = api.Collection.prototype.updateOne
    const updateSpy = vi.spyOn(api.Collection.prototype, "updateOne").mockImplementation(function (
      ...args
    ) {
      driverWrites.push(args)
      return nativeUpdateOne.apply(this, args)
    })
    await expect(
      bound.updateOne(savedElementCondition, { $addToSet: { "shipping.flags": "urgent" } }),
    ).rejects.toMatchObject({ path: "shipping.flags", reason: "unsafeNestedUpdate" })
    await expect(
      bound.updateOne(
        { $or: [{ shipping: { $hasValue: true } }, { status: "paid" }], ...savedElementCondition },
        { $addToSet: { "shipping.flags": "urgent" } },
      ),
    ).rejects.toMatchObject({ path: "shipping.flags", reason: "unsafeNestedUpdate" })
    expect(driverWrites).toHaveLength(0)
    expect((await native.findOne({ _id: ids[1] })).shipping_address.flags).toStrictEqual(["safe"])
    await bound.updateOne(
      { $and: [{ shipping: { $hasValue: true } }, savedElementCondition] },
      { $addToSet: { "shipping.flags": "urgent" } },
    )
    expect(driverWrites).toHaveLength(1)
    expect(driverWrites[0][0]).toStrictEqual({
      $and: [
        { $and: [{}, { shipping_address: { $exists: true, $ne: null } }] },
        { "shipping_address.address_list": { $elemMatch: { postal_code: "10558" } } },
      ],
    })
    expect(driverWrites[0][1].$addToSet["shipping_address.flags"]).toBe("urgent")
    expect((await native.findOne({ _id: ids[1] })).shipping_address.flags).toStrictEqual([
      "safe",
      "urgent",
    ])
    updateSpy.mockRestore()

    await native.deleteMany({})
  })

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
    schema.shopCustomers = api.collection("mutated_customers", {
      id: api.objectId("_id"),
      code: api.string("wrong_code"),
      name: api.string(),
    })
    const orderIds = Array.from({ length: 3 }, () => new api.ObjectId())
    const customerIds = Array.from({ length: 3 }, () => new api.ObjectId())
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
    const pipelines = []
    const nativeAggregate = api.Collection.prototype.aggregate
    const aggregateSpy = vi
      .spyOn(api.Collection.prototype, "aggregate")
      .mockImplementation(function (pipeline, ...args) {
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
      }
      const parent = bound.shopOrders.aggregate({ session })
      const joined = parent.lookup(saved)
      saved.from = "mutated"
      saved.localField = "bad"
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
          matches: matches.map(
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
      expect(rows[1].matches[0].id).toStrictEqual(customerIds[0])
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
        )[0].matches.map(({ name }) => name),
      ).toStrictEqual(["Other database"])
      expect(() =>
        bound.shopOrders.aggregate().lookup({
          from: "shopCustomers",
          localField: "customer_id",
          foreignField: "code",
          as: "matches",
        }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.shopOrders.aggregate().lookup({
          from: "lookup_customers",
          localField: "customerId",
          foreignField: "code",
          as: "matches",
        }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
        bound.shopOrders.aggregate().lookup({
          from: "shopCustomers",
          localField: "customerId",
          foreignField: "customer_code",
          as: "matches",
        }),
      ).toThrow(api.MongoShapeValidationError)
      expect(() =>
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
      expect(() => bound.shopOrders.aggregate().lookup(symbolOption)).toThrow(
        api.MongoShapeValidationError,
      )
      expect(() =>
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
    const ids = Array.from({ length: 3 }, () => new api.ObjectId())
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
          preserved.find(({ buyer }) => buyer === "none"),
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
          matches: matches.map(({ _id: id, customer_code: code, display_name: displayName }) => ({
            id,
            code,
            displayName,
          })),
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
          matches.some(({ display_name }) => display_name === 17),
        ),
      ).toBe(true)
      expect(
        malformedNative.some(({ matches }) =>
          matches.some(
            (customer) => customer.customer_code === "missing" && !("display_name" in customer),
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
})

const createShopBindings = (database) => {
  const address = api.object("shipping_address", {
    postalCode: api.string("postal_code"),
  })
  const fields = {
    id: api.objectId("_id"),
    customerId: api.string("customer_id"),
    status: api.oneOf(["open", "paid"]).default("open"),
    amount: api.number(),
  }
  const optional = api.collection("orders", {
    ...fields,
    shipping: address.nullable().optional().default(null),
  })
  const required = api.collection("orders", {
    ...fields,
    shipping: address.nullable(),
  })
  return {
    optional: api.mongoshape(database, { schema: { orders: optional } }).orders,
    required: api.mongoshape(database, { schema: { orders: required } }).orders,
  }
}

describe("existing shop adoption", () => {
  let shopClient,
    database,
    native,
    orderFindCommands,
    orderAggregateCommands,
    ids,
    optionalOrders,
    requiredOrders,
    createdIds

  beforeEach(async () => {
    createdIds = []
    shopClient = new api.MongoClient(process.env.MONGODB_URI, { monitorCommands: true })
    await shopClient.connect()
    database = shopClient.db(shopDatabaseName)
    native = database.collection("orders")
    orderFindCommands = []
    orderAggregateCommands = []
    shopClient.on("commandStarted", (event) => {
      if (event.commandName === "find" && event.command.find === "orders")
        orderFindCommands.push(event)
      if (event.commandName === "aggregate" && event.command.aggregate === "numeric_orders")
        orderAggregateCommands.push(event)
    })
    ids = ["11", "12", "13", "14"].map((id) => new api.ObjectId(`0000000000000000000000${id}`))
    ;({ optional: optionalOrders, required: requiredOrders } = createShopBindings(database))
  }, 120_000)

  afterEach(async () => {
    if (!shopClient) return
    try {
      if (native && ids) {
        if (createdIds.length > 0) await native.deleteMany({ _id: { $in: createdIds } })
        await native.updateOne({ _id: ids[3] }, { $set: { status: "open" } })
        await database.collection("numeric_orders").deleteMany({})
      }
    } finally {
      await shopClient.close()
      shopClient = undefined
    }
  })

  it("maps customer and shipping fields while keeping missing shipping optional", async () => {
    expect(shopApp.driverAfter.packagePath).toBe(shopApp.driverBefore.packagePath)
    expect(shopApp.driverAfter.version).toBe(shopApp.driverBefore.version)
    expect(shopApp.appDriverPath).toBe(shopApp.packageDriverPath)
    expect(shopApp.appPackage.dependencies.mongodb).toBe(shopApp.driverAfter.version)

    expect(await optionalOrders.findOne({ id: ids[0] })).not.toHaveProperty("shipping")
    await expect(requiredOrders.findOne({ id: ids[0] })).rejects.toMatchObject({
      phase: "result",
      path: "shipping",
    })
    for (const bound of [optionalOrders, requiredOrders]) {
      expect(await bound.findOne({ id: ids[1] })).toMatchObject({
        customerId: "c3",
        shipping: { postalCode: "10558" },
      })
      expect(await bound.findOne({ id: ids[2] })).toHaveProperty("shipping", null)
      await expect(bound.findOne({ id: ids[3] })).rejects.toMatchObject({
        phase: "result",
        path: "amount",
        expected: "number",
        actual: "string",
      })

      const customers = await bound
        .find({}, { projection: { id: 0, customerId: 1 }, sort: { id: 1 } })
        .toArray()
      expect(customers).toStrictEqual([
        { customerId: "c2" },
        { customerId: "c3" },
        { customerId: "c1" },
        { customerId: "c1" },
      ])
      const distinctCustomers = await bound.distinct("customerId", {})
      expect(distinctCustomers).toHaveLength(3)
      expect([...distinctCustomers].sort()).toStrictEqual(["c1", "c2", "c3"])
      expect(await bound.distinct("shipping.postalCode", {})).toEqual(["10558"])
      const postalRows = await bound
        .find({}, { projection: { id: 0, "shipping.postalCode": 1 }, sort: { id: 1 } })
        .toArray()
      expect(postalRows).toStrictEqual([{}, { shipping: { postalCode: "10558" } }, {}, {}])
      expect(Object.hasOwn(postalRows[0], "shipping")).toBe(false)
      expect(Object.hasOwn(postalRows[2], "shipping")).toBe(false)
      expect(Object.hasOwn(postalRows[3], "shipping")).toBe(false)
    }

    const mapped = await optionalOrders.findOne(
      { customerId: "c3" },
      { projection: { id: 0, customerId: 1, "shipping.postalCode": 1 } },
    )
    const direct = await native.findOne(
      { customer_id: "c3" },
      { projection: { _id: 0, customer_id: 1, "shipping_address.postal_code": 1 } },
    )
    expect(mapped).toStrictEqual({
      customerId: direct.customer_id,
      shipping: { postalCode: direct.shipping_address.postal_code },
    })

    createdIds.push(await optionalOrders.insertOne({ customerId: "c4", amount: 5 }))
    createdIds.push(await requiredOrders.insertOne({ customerId: "c5", amount: 6 }))
    const [newOptionalId, newRequiredId] = createdIds
    expect(await native.findOne({ _id: newOptionalId })).toHaveProperty("shipping_address", null)
    expect(await native.findOne({ _id: newRequiredId })).toHaveProperty("shipping_address", null)
  })

  it("updates a confirmed payment without reading or repairing its malformed amount", async () => {
    orderFindCommands.length = 0
    const update = await optionalOrders.updateOne({ id: ids[3] }, { $set: { status: "paid" } })
    expect(orderFindCommands).toHaveLength(0)
    expect(update).toMatchObject({ matchedCount: 1, modifiedCount: 1 })
    expect(await native.findOne({ _id: ids[3] })).toHaveProperty("amount", "45")
    expect(
      await optionalOrders.findOne({ id: ids[3] }, { projection: { id: 0, customerId: 1 } }),
    ).toStrictEqual({ customerId: "c1" })

    orderFindCommands.length = 0
    await expect(optionalOrders.findOne({ id: ids[3] })).rejects.toMatchObject({
      phase: "result",
      path: "amount",
      expected: "number",
      actual: "string",
    })
    expect(orderFindCommands).toHaveLength(1)
    orderFindCommands.length = 0
    await expect(
      optionalOrders.findOne({ id: ids[3] }, { projection: { id: 0, amount: 1 } }),
    ).rejects.toMatchObject({ path: "amount", expected: "number", actual: "string" })
    expect(orderFindCommands).toHaveLength(1)
  })

  it("compares typed and direct reports when aggregation skips a malformed amount", async () => {
    await optionalOrders.updateOne({ id: ids[3] }, { $set: { status: "paid" } })
    const typed = await optionalOrders
      .aggregate()
      .match({ customerId: "c1", status: "paid" })
      .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
      .toArray()
    const directReport = await native
      .aggregate([
        { $match: { customer_id: "c1", status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" }, count: { $count: {} } } },
      ])
      .toArray()
    expect(typed).toStrictEqual([{ _id: "c1", total: 65, count: 2 }])
    expect(directReport).toStrictEqual([{ _id: "c1", total: 65, count: 2 }])
    expect(
      await optionalOrders
        .aggregate()
        .match({ customerId: "c1", status: "paid" })
        .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
        .match({ total: { $gte: 100 } })
        .toArray(),
    ).toEqual([])
    expect(
      await native
        .aggregate([
          { $match: { customer_id: "c1", status: "paid" } },
          { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
          { $match: { total: { $gte: 100 } } },
        ])
        .toArray(),
    ).toStrictEqual([])

    const numericNative = database.collection("numeric_orders")
    await numericNative.insertMany([
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        status: "paid",
        amount: 65,
        shipping_address: { postal_code: "10558" },
      },
      { _id: new api.ObjectId(), customer_id: "c1", status: "paid", amount: 45 },
    ])
    const numericDefinition = api.collection("numeric_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number(),
    })
    const numericOrders = api.mongoshape(database, {
      schema: { orders: numericDefinition },
    }).orders
    const numericTyped = await numericOrders
      .aggregate()
      .match({ customerId: "c1", status: "paid" })
      .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
      .match({ total: { $gte: 100 } })
      .toArray()
    expect(numericTyped).toEqual([{ _id: "c1", total: 110, count: 2 }])
    const numericDirect = await numericNative
      .aggregate([
        { $match: { customer_id: "c1", status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" }, count: { $count: {} } } },
        { $match: { total: { $gte: 100 } } },
      ])
      .toArray()
    expect(numericDirect).toStrictEqual([{ _id: "c1", total: 110, count: 2 }])
  })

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
    const aggregateStarts = []
    const onCommand = (event) => {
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
    const makeReport = (unwindMode) =>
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
    const nativeReport = async (unwindMode, leaderLimit) => {
      const details = [{ $sort: { total: -1, _id: 1 } }]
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
        leaders: leaders.map(({ matches, ...row }) => ({
          ...row,
          ...(matches
            ? {
                matches:
                  unwindMode === "join"
                    ? matches.map(({ _id, customer_code, display_name, profile_doc }) => ({
                        id: _id,
                        code: customer_code,
                        displayName: display_name,
                        profile: { label: profile_doc.full_label },
                      }))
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
      ]) {
        const report = makeReport(mode)
        const result = await report.toArray()
        const appLeaders = result[0].leaders
        expect(appLeaders).toHaveLength(expectedLeaderCount)
        expect(result[0].summary).toStrictEqual([{ _id: null, customers: 2, revenue: 175 }])
        expect(appLeaders.filter((row) => row._id === "c1")).toHaveLength(mode === "join" ? 1 : 2)
        if (mode === "join") {
          expect(appLeaders.find((row) => row._id === "c1").matches).toHaveLength(2)
          expect(appLeaders.find((row) => row._id === "c2").matches).toStrictEqual([])
        } else {
          const c1Rows = appLeaders.filter((row) => row._id === "c1")
          expect(c1Rows.map((row) => row.total)).toStrictEqual([110, 110])
          expect(c1Rows.map((row) => row.matches.id).sort()).toStrictEqual(
            [ids.c1a, ids.c1b].sort(),
          )
          expect(c1Rows.map((row) => row.matches.profile.label).sort()).toStrictEqual([
            "A profile",
            "B profile",
          ])
          if (mode === "preserve")
            expect(appLeaders.find((row) => row._id === "c2")).toStrictEqual({
              _id: "c2",
              total: 65,
            })
        }
        const command = aggregateStarts.at(-1).command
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
      expect(limited[0].leaders).toHaveLength(2)
      expect(limited[0].summary).toStrictEqual([{ _id: null, customers: 2, revenue: 175 }])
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

  it("executes independent mapped facet branches in one parent aggregate", async () => {
    const numericNative = database.collection("numeric_orders")
    await numericNative.insertMany([
      {
        _id: new api.ObjectId(),
        customer_id: "c1",
        status: "paid",
        amount: 65,
        shipping_address: { postal_code: "10558" },
      },
      { _id: new api.ObjectId(), customer_id: "c1", status: "paid", amount: 45 },
      { _id: new api.ObjectId(), customer_id: "c2", status: "paid", amount: 65 },
      { _id: new api.ObjectId(), customer_id: "c2", status: "open", amount: 45 },
    ])
    const definition = api.collection("numeric_orders", {
      id: api.objectId("_id"),
      customerId: api.string("customer_id"),
      status: api.oneOf(["open", "paid"]),
      amount: api.number(),
      shipping: api
        .object("shipping_address", { postalCode: api.string("postal_code") })
        .optional(),
    })
    const bound = api.mongoshape(database, { schema: { orders: definition } }).orders
    const session = shopClient.startSession()
    let callbackCalls = 0
    const source = bound
      .aggregate({ session })
      .match({ status: "paid" })
      .group({ _id: "$customerId", total: { $sum: "$amount" } })
    const report = source.facet({
      leaders: (branch) => {
        callbackCalls += 1
        return branch
          .sort({ total: -1, _id: 1 })
          .limit(1)
          .project({ _id: 0, customerId: "$_id", total: 1 })
      },
      summary: (branch) => {
        callbackCalls += 1
        return branch.group({
          _id: null,
          customers: { $count: {} },
          revenue: { $sum: "$total" },
        })
      },
    })
    expect(callbackCalls).toBe(2)
    expect(orderAggregateCommands).toHaveLength(0)
    const result = await report.toArray()
    expect(result).toStrictEqual([
      {
        leaders: [{ customerId: "c1", total: 110 }],
        summary: [{ _id: null, customers: 2, revenue: 175 }],
      },
    ])
    expect(orderAggregateCommands).toHaveLength(1)
    expect(orderAggregateCommands[0].command.pipeline).toStrictEqual([
      { $match: { status: "paid" } },
      { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
      {
        $facet: {
          leaders: [
            {
              $sort: new Map([
                ["total", -1],
                ["_id", 1],
              ]),
            },
            { $limit: 1 },
            { $project: { _id: 0, customerId: "$_id", total: 1 } },
          ],
          summary: [
            { $group: { _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } } },
          ],
        },
      },
    ])
    expect(orderAggregateCommands[0].command.lsid).toStrictEqual(session.id)
    expect(callbackCalls).toBe(2)
    expect(await source.toArray()).toHaveLength(2)
    expect(orderAggregateCommands).toHaveLength(2)
    expect(await report.toArray()).toStrictEqual(result)
    expect(orderAggregateCommands).toHaveLength(3)
    expect(callbackCalls).toBe(2)
    const nativeFacet = await numericNative
      .aggregate([
        { $match: { status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
        {
          $facet: {
            leaders: [
              { $sort: { total: -1, _id: 1 } },
              { $limit: 1 },
              { $project: { _id: 0, customerId: "$_id", total: 1 } },
            ],
            summary: [
              { $group: { _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } } },
            ],
          },
        },
      ])
      .toArray()
    const leaders = await numericNative
      .aggregate([
        { $match: { status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
        { $sort: { total: -1, _id: 1 } },
        { $limit: 1 },
        { $project: { _id: 0, customerId: "$_id", total: 1 } },
      ])
      .toArray()
    const summary = await numericNative
      .aggregate([
        { $match: { status: "paid" } },
        { $group: { _id: "$customer_id", total: { $sum: "$amount" } } },
        { $group: { _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } } },
      ])
      .toArray()
    expect(nativeFacet).toStrictEqual(result)
    expect(leaders).toStrictEqual(result[0].leaders)
    expect(summary).toStrictEqual(result[0].summary)
    const aggregateSpy = vi.spyOn(api.Collection.prototype, "aggregate")
    try {
      const iterator = report[Symbol.asyncIterator]()
      expect((await iterator.next()).done).toBe(false)
      const cursor = aggregateSpy.mock.results.at(-1).value
      const closeSpy = vi.spyOn(cursor, "close")
      await iterator.return()
      expect(closeSpy).toHaveBeenCalledOnce()
    } finally {
      aggregateSpy.mockRestore()
    }
    const mappedBranch = await bound
      .aggregate({ session })
      .facet({ rows: (branch) => branch.project({ id: 0, customerId: 1, amount: 1 }) })
      .project({ rows: 1 })
      .toArray()
    const nativeMappedBranch = await numericNative
      .aggregate([
        { $facet: { rows: [{ $project: { _id: 0, customer_id: 1, amount: 1 } }] } },
        { $project: { rows: 1 } },
      ])
      .toArray()
    expect(mappedBranch).toStrictEqual(
      nativeMappedBranch.map(({ rows }) => ({
        rows: rows.map(({ customer_id, ...row }) => ({ ...row, customerId: customer_id })),
      })),
    )
    expect(mappedBranch[0].rows).toHaveLength(4)
    const nestedMapped = await bound
      .aggregate()
      .facet({
        matches: (branch) =>
          branch.match({ "shipping.postalCode": "10558" }).project({ id: 0, shipping: 1 }),
      })
      .toArray()
    expect(nestedMapped).toStrictEqual([{ matches: [{ shipping: { postalCode: "10558" } }] }])
    const nestedCommand = orderAggregateCommands.at(-1).command.pipeline
    expect(nestedCommand).toContainEqual({
      $facet: {
        matches: [
          { $match: { "shipping_address.postal_code": "10558" } },
          { $project: { _id: 0, shipping_address: 1 } },
        ],
      },
    })
    const emptyLeaderReport = await source
      .facet({
        leaders: (branch) => branch.match({ _id: "missing" }).limit(1),
        summary: (branch) =>
          branch.group({ _id: null, customers: { $count: {} }, revenue: { $sum: "$total" } }),
      })
      .toArray()
    expect(emptyLeaderReport).toStrictEqual([
      {
        leaders: [],
        summary: [{ _id: null, customers: 2, revenue: 175 }],
      },
    ])
    const noInputReport = await bound
      .aggregate({ session })
      .match({ status: "open", amount: { $gt: 1000 } })
      .facet({
        leaders: (branch) => branch.limit(1),
        summary: (branch) => branch.group({ _id: null, customers: { $count: {} } }),
      })
      .toArray()
    expect(noInputReport).toStrictEqual([{ leaders: [], summary: [] }])
    await session.endSession()
  })

  it("rejects invalid facet records and stale callback builders before driver work", async () => {
    const bound = api.mongoshape(database, {
      schema: {
        orders: api.collection("numeric_orders", {
          id: api.objectId("_id"),
          customerId: api.string("customer_id"),
          status: api.oneOf(["open", "paid"]),
          amount: api.number(),
          shipping: api
            .object("shipping_address", { postalCode: api.string("postal_code") })
            .optional(),
        }),
      },
    }).orders
    for (const name of ["", "_id", "$bad", "bad.name", "bad\0name"])
      expect(() => bound.aggregate().facet({ [name]: (branch) => branch.limit(1) })).toThrow()
    expect(() => bound.aggregate().facet({})).toThrow()
    expect(() => bound.aggregate().facet({ visible: (branch) => branch.limit(1) }, {})).toThrow()
    const hidden = { visible: (branch) => branch.limit(1) }
    Object.defineProperty(hidden, "hidden", { value: (branch) => branch.limit(1) })
    expect(() => bound.aggregate().facet(hidden)).toThrow()
    const thrown = new Error("callback failure")
    expect(() =>
      bound.aggregate().facet({
        broken: () => {
          throw thrown
        },
      }),
    ).toThrow(thrown)
    let stale
    expect(() =>
      bound.aggregate().facet({
        first: (branch) => (stale = branch.match({ status: "paid" })),
        second: () => stale,
      }),
    ).toThrow(TypeError)
    expect(() => bound.aggregate().facet({ first: (branch) => branch })).toThrow(TypeError)
    expect(() => bound.aggregate().facet({ first: () => Promise.resolve({}) })).toThrow(TypeError)
    const prior = bound.aggregate().match({ status: "paid" })
    expect(() => bound.aggregate().facet({ first: () => prior })).toThrow(TypeError)
    let mutationCalls = 0
    const callbacks = {
      first: (branch) => {
        mutationCalls += 1
        callbacks.second = () => {
          throw new Error("mutated callback ran")
        }
        return branch.limit(1)
      },
      second: (branch) => {
        mutationCalls += 1
        return branch.limit(1)
      },
    }
    bound.aggregate().facet(callbacks)
    expect(mutationCalls).toBe(2)
    await database.collection("numeric_orders").insertOne({
      _id: new api.ObjectId(),
      customer_id: "bad",
      status: "open",
      amount: "invalid",
    })
    await expect(
      bound
        .aggregate()
        .match({ status: "open" })
        .facet({
          leaders: (branch) => branch.project({ id: 0, customerId: 1, total: "$amount" }),
        })
        .toArray(),
    ).rejects.toMatchObject({
      operation: "aggregate",
      phase: "result",
      path: "leaders.0.total",
      rowIndex: 0,
    })
  })
})

it("offers current pipeline fields and stage-only methods inside facet callbacks", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "facet-completion-probe.ts")
  const source = [
    'import { collection, object, objectId, string, number, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), customerId: string("customer_id"), amount: number(), status: string() })',
    'const customer = collection("customers", { id: objectId("_id"), code: string("customer_code"), displayName: string("display_name"), profile: object("profile_doc", { label: string("full_label") }) })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition, customers: customer } }).orders",
    'bound.aggregate().group({ _id: "$customerId", total: { $sum: "$amount" } }).facet({ leaders: (branch) => branch.sort({  }) })',
    "bound.aggregate().facet({ leaders: (branch) => branch. })",
    'bound.aggregate().group({ _id: "$customerId", total: { $sum: "$amount" } }).facet({ leaders: (branch) => branch.match({ total: 1 }).sort({  }) })',
    "bound.aggregate().facet({ leaders: (branch) => branch.limit(1). })",
    'bound.aggregate().group({ _id: "$customerId", total: { $sum: "$amount" } }).facet({ leaders: (branch) => branch.lookup({ from: "orders", localField: "_id", foreignField: "customerId", as: "matches" }). })',
    'bound.aggregate().group({ _id: "$customerId", total: { $sum: "$amount" } }).facet({ leaders: (branch) => branch.lookup({ from: "customers", localField: "_id", foreignField: "code", as: "matches" }).unwind("$matches").sort({  }) })',
  ].join("\n")
  const options = ts.getParsedCommandLineOfConfigFile(
    join(shopApp.consumerDirectory, "tsconfig.json"),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
      },
    },
  ).options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const fieldEntries = probe.entriesAt(fileName, source.indexOf("sort({  })") + "sort({ ".length)
  expect(fieldEntries).toEqual(expect.arrayContaining(["_id", "total"]))
  expect(fieldEntries).not.toContain("status")
  const methodEntries = probe.entriesAt(fileName, source.indexOf("branch. }") + "branch.".length)
  expect(methodEntries).toEqual(
    expect.arrayContaining([
      "match",
      "group",
      "sort",
      "skip",
      "limit",
      "project",
      "lookup",
      "unwind",
    ]),
  )
  for (const forbidden of ["toArray", "facet"]) expect(methodEntries).not.toContain(forbidden)
  const chainedFieldEntries = probe.entriesAt(
    fileName,
    source.indexOf("branch.match({ total: 1 }).sort({  })") +
      "branch.match({ total: 1 }).sort({ ".length,
  )
  expect(chainedFieldEntries).toEqual(expect.arrayContaining(["_id", "total"]))
  expect(chainedFieldEntries).not.toContain("amount")
  const chainedMethodEntries = probe.entriesAt(
    fileName,
    source.indexOf("branch.limit(1). }") + "branch.limit(1).".length,
  )
  expect(chainedMethodEntries).toEqual(
    expect.arrayContaining([
      "match",
      "group",
      "sort",
      "skip",
      "limit",
      "project",
      "lookup",
      "unwind",
    ]),
  )
  for (const forbidden of ["toArray", "facet"])
    expect(chainedMethodEntries).not.toContain(forbidden)
  const afterLookupMethods = probe.entriesAt(
    fileName,
    source.indexOf('as: "matches" }). }') + 'as: "matches" }).'.length,
  )
  expect(afterLookupMethods).toEqual(expect.arrayContaining(["unwind", "lookup", "match", "group"]))
  expect(afterLookupMethods).not.toContain("toArray")
  const childEntries = probe.entriesAt(
    fileName,
    source.lastIndexOf("sort({  })") + "sort({ ".length,
  )
  expect(childEntries).toEqual(
    expect.arrayContaining([
      '"matches.id"',
      '"matches.code"',
      '"matches.displayName"',
      '"matches.profile.label"',
    ]),
  )
}, 120_000)

it("keeps lookup top-level and facet restrictions intact through property descriptors", async () => {
  const local = api.collection("lookup_top_level_local", {
    id: api.objectId("_id"),
    details: api.object({ code: api.string() }),
  })
  const foreign = api.collection("lookup_top_level_foreign", {
    id: api.objectId("_id"),
    details: api.object({ code: api.string() }),
  })
  const client = new api.MongoClient("mongodb://127.0.0.1:27017")
  const bound = api.mongoshape(client.db(), { schema: { local, foreign } }).local
  expect(() =>
    bound.aggregate().lookup({
      from: "foreign",
      localField: "details.code",
      foreignField: "details.code",
      as: "matches",
    }),
  ).toThrow(api.MongoShapeValidationError)
  expect(() =>
    bound.aggregate().lookup({
      from: "foreign",
      localField: "_id.component",
      foreignField: "details.code",
      as: "matches",
    }),
  ).toThrow(api.MongoShapeValidationError)
  expect(() =>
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

it("offers only application field names for read options and distinct paths", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "read-completion-probe.ts")
  const source = [
    'import { collection, objectId, string, number, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'const definition = collection("orders", { orderId: objectId("_id"), _id: string("legacy_id"), customerId: string("customer_id"), amount: number() })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    "bound.find({  })",
    "bound.find({}, { projection: {  } })",
    "bound.find({}, { sort: {  } })",
    'bound.distinct("", {})',
  ].join("\n")
  const options = ts.getParsedCommandLineOfConfigFile(
    join(shopApp.consumerDirectory, "tsconfig.json"),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
      },
    },
  ).options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const completions = (needle, offset = 0) =>
    probe.entriesAt(fileName, source.indexOf(needle) + offset)
  for (const entries of [
    completions("bound.find({  })", "bound.find({ ".length),
    completions("projection: {  }", "projection: { ".length),
    completions("sort: {  }", "sort: { ".length),
    completions('bound.distinct("", {})', 'bound.distinct("'.length),
  ]) {
    expect(entries).toEqual(expect.arrayContaining(["orderId", "_id", "customerId", "amount"]))
    expect(entries).not.toContain("customer_id")
  }
}, 120_000)
