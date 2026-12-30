import { it, expect } from "vitest"
import { createRequire } from "node:module"
import { rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { shopApp } from "../helpers/installed.ts"
import type tsApi from "typescript"

const createCompletionProbe = (
  ts: typeof tsApi,
  sources: Record<string, string>,
  options: tsApi.CompilerOptions,
  currentDirectory: string,
) => {
  let source = Object.values(sources)[0]!
  let version = 0
  const fileName = Object.keys(sources)[0]!
  const host: tsApi.LanguageServiceHost = {
    getCompilationSettings: () => options,
    getScriptFileNames: () => [fileName],
    getScriptVersion: () => String(version),
    getScriptSnapshot: (name) =>
      name === fileName
        ? ts.ScriptSnapshot.fromString(source)
        : ts.sys.fileExists(name)
          ? ts.ScriptSnapshot.fromString(ts.sys.readFile(name)!)
          : undefined,
    getCurrentDirectory: () => currentDirectory,
    getDefaultLibFileName: (config) => ts.getDefaultLibFilePath(config),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
  }
  const service = ts.createLanguageService(host)
  return {
    diagnostics() {
      return service.getSemanticDiagnostics(fileName)
    },
    entriesAt(fileName: string, position: number) {
      return (
        service
          .getCompletionsAtPosition(fileName, position, {})
          ?.entries.map((entry) => entry.name) ?? []
      )
    },
    setSource(nextSource: string) {
      source = nextSource
      version += 1
      service.cleanupSemanticCache()
    },
  }
}

it("offers declared fields in filters and opted-in rows and requires narrowing extra values", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "completion-probe.ts")
  const source = [
    'import { collection, objectId, string, number, oneOf, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), customerId: string("customer_id"), amount: number(), status: oneOf(["open", "paid"]) }, { includeUndeclared: true })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    "bound.find({  })",
    "const row = await bound.findOne({}, { includeUndeclared: true })",
    "if (row) row.legacy_ref.toUpperCase()",
    "const inherited = await bound.findOne({})",
    "if (inherited) inherited.legacy_ref.toUpperCase()",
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
  )!.options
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
  const rowFields = probe.entriesAt(fileName, source.indexOf("legacy_ref"))
  expect(rowFields).toEqual(expect.arrayContaining(["id", "customerId", "amount", "status"]))
  expect(rowFields).not.toContain("customer_id")
  const inheritedFields = probe.entriesAt(fileName, source.lastIndexOf("legacy_ref"))
  expect(inheritedFields).toEqual(expect.arrayContaining(["id", "customerId", "amount", "status"]))
  expect(inheritedFields).not.toContain("customer_id")
  expect(probe.diagnostics()).toMatchObject([
    { start: source.indexOf("row.legacy_ref"), messageText: expect.stringContaining("unknown") },
    {
      start: source.indexOf("inherited.legacy_ref"),
      messageText: expect.stringContaining("unknown"),
    },
  ])
}, 120_000)

it("completes string filter operators and diagnoses a pattern on an ObjectId field", async () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "scalar-filter-completion-probe.ts")
  const source = [
    'import { array, collection, object, objectId, oneOf, string, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'import { ObjectId } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), customerId: string(), tags: array("labels", oneOf(["sale", "vip"])), addresses: array(object({ country: oneOf(["GR", "US"]) })) })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    "bound.find({ id: { $gte: new ObjectId() } })",
    "bound.find({ customerId: {  } })",
    "bound.find({ tags: {  } })",
    "bound.find({ tags: { $elemMatch: {  } } })",
    "bound.find({ addresses: { $elemMatch: { country: {  } } } })",
    'bound.find({ id: { $regex: "not allowed" } })',
  ].join("\n")
  await writeFile(fileName, source)
  const parsed = ts.getParsedCommandLineOfConfigFile(
    join(shopApp.consumerDirectory, "tsconfig.json"),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
      },
    },
  )!
  try {
    const probe = createCompletionProbe(
      ts,
      { [fileName]: source },
      parsed.options,
      shopApp.consumerDirectory,
    )
    const completionPosition = source.indexOf("customerId: {  }") + "customerId: { ".length
    expect(probe.entriesAt(fileName, completionPosition)).toEqual(
      expect.arrayContaining(["$regex", "$not"]),
    )
    const arrayOperatorPosition = source.indexOf("tags: {  }") + "tags: { ".length
    expect(probe.entriesAt(fileName, arrayOperatorPosition)).toEqual(
      expect.arrayContaining(["$in", "$nin", "$elemMatch"]),
    )
    const scalarElementPosition = source.indexOf("$elemMatch: {  }") + "$elemMatch: { ".length
    expect(probe.entriesAt(fileName, scalarElementPosition)).toEqual(
      expect.arrayContaining(["$eq", "$in", "$gte"]),
    )
    const embeddedElementPosition = source.indexOf("country: {  }") + "country: { ".length
    expect(probe.entriesAt(fileName, embeddedElementPosition)).toEqual(
      expect.arrayContaining(["$eq", "$in", "$nin"]),
    )
    const validRegexSource = source
      .replace("customerId: {  }", 'customerId: { $regex: "^c", $options: "i" }')
      .replace("tags: {  }", 'tags: { $in: ["sale"] }')
      .replace("$elemMatch: {  }", '$elemMatch: { $eq: "sale" }')
      .replace("country: {  }", 'country: { $in: ["GR"] }')
    probe.setSource(validRegexSource)
    await writeFile(fileName, validRegexSource)
    const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([fileName], parsed.options))
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBeGreaterThan(
      validRegexSource.indexOf('bound.find({ id: { $regex: "not allowed"'),
    )
  } finally {
    await rm(fileName, { force: true })
  }
}, 120_000)

it("completes upsert update operators and types custom root IDs", async () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "upsert-editor-probe.ts")
  const source = [
    'import { collection, number, objectId, string, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'import { ObjectId } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), customerId: string(), amount: number() })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    'bound.updateOne({ customerId: "c1" }, {  }, {  })',
    'bound.updateOne({ customerId: "c1" }, { $setOnInsert: { id: new ObjectId(), amount: 1 } }, { upsert: true })',
    'bound.updateOne({ customerId: "c1" }, { $setOnInsert: { id: "wrong", amount: 1 } }, { upsert: true })',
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
  )!.options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const operatorPosition = source.indexOf("{  }") + 2
  expect(probe.entriesAt(fileName, operatorPosition)).toContain("$setOnInsert")
  const optionPosition = source.indexOf("{  })") + 2
  expect(probe.entriesAt(fileName, optionPosition)).toContain("upsert")
  const diagnosticSource = source.replace('bound.updateOne({ customerId: "c1" }, {  }, {  })\n', "")
  probe.setSource(diagnosticSource)
  await writeFile(fileName, diagnosticSource)
  const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([fileName], options))
  expect(diagnostics).toHaveLength(1)
  const invalidCallStart = diagnosticSource.lastIndexOf("bound.updateOne")
  expect(diagnostics[0]!.start).toBeGreaterThanOrEqual(invalidCallStart)
  expect(diagnostics[0]!.start).toBeLessThan(diagnosticSource.length)
})

it("completes replacement fields and diagnoses incomplete custom-ID upserts", async () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "replacement-editor-probe.ts")
  const source = [
    'import { collection, string, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'const definition = collection("orders", { id: string("_id"), label: string(), status: string().default("open") })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    "bound.replaceOne({  }, {  }, {  })",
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
  )!.options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const filterPosition = source.indexOf("{  }") + 2
  expect(probe.entriesAt(fileName, filterPosition)).toEqual(expect.arrayContaining(["id", "label"]))
  const replacementPosition = source.indexOf("{  }, {  }") + "{  }, { ".length
  expect(probe.entriesAt(fileName, replacementPosition)).toEqual(
    expect.arrayContaining(["label", "status"]),
  )
  expect(probe.entriesAt(fileName, replacementPosition)).not.toContain("id")
  const optionPosition = source.lastIndexOf("{  }") + 2
  expect(probe.entriesAt(fileName, optionPosition)).toContain("upsert")

  const invalidSource = source.replace(
    "bound.replaceOne({  }, {  }, {  })",
    'bound.replaceOne({ label: "new" }, { label: "new", status: "open" }, { upsert: true })\nbound.replaceOne({ id: "known" }, { label: "new" }, { upsert: true })',
  )
  probe.setSource(invalidSource)
  await writeFile(fileName, invalidSource)
  const diagnostics = ts.getPreEmitDiagnostics(ts.createProgram([fileName], options))
  expect(diagnostics).toHaveLength(2)
  for (const diagnostic of diagnostics)
    expect(diagnostic.start).toBeGreaterThan(invalidSource.indexOf("bound.replaceOne"))
  await rm(fileName, { force: true })
})

it("completes scalar update operators and diagnoses invalid update operands", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "scalar-update-editor-probe.ts")
  const source = [
    'import { collection, date, number, objectId, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'import { ObjectId } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), amount: number(), updatedAt: date("updated_at") })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    "bound.updateOne({ id: new ObjectId() }, {  })",
    'bound.updateOne({ id: new ObjectId() }, { $mul: { amount: "bad" } })',
    'bound.updateOne({ id: new ObjectId() }, { $min: { amount: "bad" } })',
    "bound.updateOne({ id: new ObjectId() }, { $currentDate: { amount: true } })",
    "bound.updateOne({ id: new ObjectId() }, { $max: { id: new ObjectId() } })",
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
  )!.options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const operatorPosition = source.indexOf("{  }") + 2
  expect(probe.entriesAt(fileName, operatorPosition)).toEqual(
    expect.arrayContaining(["$mul", "$min", "$max", "$currentDate"]),
  )
  const diagnosticSource = source.replace("bound.updateOne({ id: new ObjectId() }, {  })\n", "")
  probe.setSource(diagnosticSource)
  const diagnostics = probe.diagnostics()
  expect(diagnostics).toHaveLength(4)
  const sourceLines = diagnosticSource.split("\n")
  const actualLines = diagnostics
    .map((diagnostic) => diagnostic.file?.getLineAndCharacterOfPosition(diagnostic.start!).line)
    .sort()
  const expectedLines = ["$mul:", "$min:", "$currentDate:", "$max:"].map((operator) =>
    sourceLines.findIndex((line) => line.includes(operator)),
  )
  expect(actualLines).toEqual(expectedLines.sort())
}, 120_000)

it("completes array mutation values and diagnoses malformed modifiers and pull conditions", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "array-update-editor-probe.ts")
  const source = [
    'import { array, collection, object, objectId, string, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'import { ObjectId } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), addresses: array(object({ postalCode: string("postal_code") }).nullable()) })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    "bound.updateOne({ id: new ObjectId() }, {  })",
    'bound.updateOne({ id: new ObjectId() }, { $push: { addresses: { $each: [{ postalCode: "10558" }], postalCode: "11527" } } })',
    "bound.updateOne({ id: new ObjectId() }, { $pull: { addresses: { postalCode: { $gte: 2 } } } })",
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
  )!.options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const position = source.indexOf("{  }") + 2
  expect(probe.entriesAt(fileName, position)).toEqual(
    expect.arrayContaining(["$push", "$addToSet", "$pull"]),
  )
  const diagnosticSource = source.replace("bound.updateOne({ id: new ObjectId() }, {  })\n", "")
  probe.setSource(diagnosticSource)
  const diagnostics = probe.diagnostics()
  expect(diagnostics).toHaveLength(2)
  const lines = diagnostics
    .map((diagnostic) => diagnostic.file!.getLineAndCharacterOfPosition(diagnostic.start!).line)
    .sort()
  expect(lines).toEqual([6, 7])
}, 120_000)

it("keeps custom root identifier inference and diagnoses missing IDs and mixed-kind joins", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "identifier-editor-probe.ts")
  const source = [
    'import { collection, string, uuid, mongoshape } from "mongoshape"',
    'import type { Db } from "mongodb"',
    'import { UUID } from "mongodb"',
    'const local = collection("local", { id: string("_id"), foreignId: uuid("foreign_id") })',
    'const foreign = collection("foreign", { id: uuid("_id"), foreignId: uuid("foreign_id") })',
    'const other = collection("other", { id: string("_id"), foreignId: string("foreign_id") })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { local, foreign, other } })",
    'const inserted: Promise<string> = bound.local.insertOne({ id: "order-1", foreignId: new UUID() })',
    "bound.local.insertOne({ foreignId: new UUID() })",
    'bound.local.aggregate().lookup({ from: "other", localField: "foreignId", foreignField: "foreignId", as: "mixed" })',
    "bound.local.find({  })",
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
  )!.options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const fieldEntries = probe.entriesAt(fileName, source.indexOf("  })") + 2)
  expect(fieldEntries).toEqual(expect.arrayContaining(["id", "foreignId"]))
  const diagnostics = probe.diagnostics()
  expect(diagnostics).toHaveLength(2)
  const errorSource = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest)
  const actualLines = diagnostics
    .map((diagnostic) => ts.getLineAndCharacterOfPosition(errorSource, diagnostic.start!).line)
    .sort()
  const expectedLines = [
    source.slice(0, source.indexOf("bound.local.insertOne({ foreignId")).split("\n").length - 1,
    source.slice(0, source.indexOf('from: "other"')).split("\n").length - 1,
  ].sort()
  expect(actualLines).toEqual(expectedLines)
}, 120_000)

it("offers each aggregation row shape and diagnoses a discarded field at its use", async () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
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
  const ts: typeof tsApi = consumerRequire("typescript")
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
      line: diagnostic.file!.getLineAndCharacterOfPosition(diagnostic.start!).line,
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
    expect(diagnostics[3]!.message).toContain("Update path 'shipping.details.label'")
    expect(diagnostics[3]!.message).toContain("condition on 'shipping.details'")
  } finally {
    await rm(fileName, { force: true })
  }
}, 120_000)

it("completes and diagnoses array filter fields from the actual positional array", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
  const fileName = join(shopApp.consumerDirectory, "array-filter-editor-probe.ts")
  const source = [
    'import { array, collection, mongoshape, object, objectId, number, string } from "mongoshape"',
    'import { ObjectId } from "mongodb"',
    'import type { Db } from "mongodb"',
    'const definition = collection("orders", { id: objectId("_id"), names: array(object({ name: string() })), scores: array(object({ score: number() })) })',
    "declare const native: Db",
    "const bound = mongoshape(native, { schema: { orders: definition } }).orders",
    'bound.updateOne({ id: new ObjectId() }, { $set: { "names.$[name].name": "Ada" } }, {  })',
    'bound.updateOne({ id: new ObjectId() }, { $set: { "names.$[name].name": "Ada" } }, { arrayFilters: [{ "name.score": { $gt: 1 } }] })',
  ].join("\n")
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    ts.getParsedCommandLineOfConfigFile(
      join(shopApp.consumerDirectory, "tsconfig.json"),
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
          throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
        },
      },
    )!.options,
    shopApp.consumerDirectory,
  )
  const completions = probe.entriesAt(
    fileName,
    source.indexOf("{  }", source.indexOf("names.$[name].name")) + 2,
  )
  expect(completions).toContain("arrayFilters")
  const diagnostics = probe.diagnostics()
  expect(diagnostics).toHaveLength(1)
  expect(ts.flattenDiagnosticMessageText(diagnostics[0]!.messageText, "\n")).toContain("name.score")
})

it("offers current pipeline fields and stage-only methods inside facet callbacks", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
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
  )!.options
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

it("offers only application field names for read options and distinct paths", () => {
  const consumerRequire = createRequire(join(shopApp.consumerDirectory, "package.json"))
  const ts: typeof tsApi = consumerRequire("typescript")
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
  )!.options
  const probe = createCompletionProbe(
    ts,
    { [fileName]: source },
    options,
    shopApp.consumerDirectory,
  )
  const completions = (needle: string, offset = 0) =>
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
