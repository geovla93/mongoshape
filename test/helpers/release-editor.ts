import assert from "node:assert/strict"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

import type tsApi from "typescript"

type NativeDiagnostic = {
  pos: number
  end: number
  code: number
  text: string
  messageChain?: NativeDiagnostic[]
}
type Diagnostic = { start: number; end: number; code: number; message: string }
type Completions = { entries: readonly { name: string }[] }

const sourcePath = join(import.meta.dirname, "..", "editor", "editor.ts")
const sourceTemplate = await readFile(sourcePath, "utf8")

function compilerApi(consumerDirectory: string) {
  const appRequire = createRequire(join(consumerDirectory, "package.json"))
  const tsPath = appRequire.resolve("typescript")
  return { appRequire, ts: appRequire(tsPath) as typeof tsApi, tsPath }
}

function nativeDiagnosticMessage(diagnostic: NativeDiagnostic): string {
  return [diagnostic.text, ...(diagnostic.messageChain ?? []).map(nativeDiagnosticMessage)].join(
    "\n",
  )
}

function completionPosition(source: string, marker: string) {
  const token = `/*completion:${marker}*/`
  const found = source.indexOf(token)
  assert.notEqual(found, -1, `missing completion marker ${marker}`)
  return source.slice(0, found).replaceAll(/\/\*completion:[A-Za-z]+\*\//g, "").length
}

function normaliseDiagnostic(
  diagnostic: NativeDiagnostic | tsApi.Diagnostic,
  ts: typeof tsApi,
): Diagnostic {
  const native = "pos" in diagnostic
  const start = native ? diagnostic.pos : diagnostic.start!
  const end = native ? diagnostic.end : start + diagnostic.length!
  const message = native
    ? nativeDiagnosticMessage(diagnostic)
    : ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")
  return {
    code: diagnostic.code,
    start,
    end,
    message,
  }
}

function assertAt(source: string, diagnostics: Diagnostic[], needle: string, label: string) {
  const start = source.indexOf(needle)
  assert.notEqual(start, -1, `missing diagnostic anchor ${label}: ${needle}`)
  const end = start + needle.length
  const diagnostic = diagnostics.find((item) => item.start < end && item.end > start)
  assert.ok(diagnostic, `expected a diagnostic at ${label} (${needle})`)
  return diagnostic
}

function readableDiagnostic(source: string, diagnostic: Diagnostic) {
  const before = source.slice(0, diagnostic.start)
  const line = before.split("\n").length
  const column = before.length - before.lastIndexOf("\n")
  const lineEnd = source.indexOf("\n", diagnostic.start)
  return {
    line,
    column,
    code: diagnostic.code,
    message: diagnostic.message.slice(0, 180),
    source: source
      .slice(before.lastIndexOf("\n") + 1, lineEnd < 0 ? source.length : lineEnd)
      .trim(),
  }
}

export async function verifyEditor(consumerDirectory: string) {
  const started = performance.now()
  const { appRequire, ts, tsPath } = compilerApi(consumerDirectory)
  const version = ts.version
  const major = Number(version.split(".")[0])
  assert.ok([5, 6, 7].includes(major), `unsupported compiler version ${version}`)
  const fixtureDirectory = join(consumerDirectory, "editor")
  await mkdir(fixtureDirectory, { recursive: true })
  const fixture = join(fixtureDirectory, "editor.ts")
  const configPath = join(fixtureDirectory, "tsconfig.json")
  const config = {
    extends: "../tsconfig.json",
    compilerOptions: { noEmit: true },
    files: ["editor.ts"],
  }
  await writeFile(configPath, JSON.stringify(config, null, 2))
  const source = sourceTemplate.replaceAll(/\/\*completion:[A-Za-z]+\*\//g, "")
  await writeFile(fixture, source)

  let diagnostics: Diagnostic[]
  let getCompletions: (position: number) => Completions | undefined
  let close
  if (major < 7) {
    const configFile = ts.readConfigFile(configPath, ts.sys.readFile)
    const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, fixtureDirectory)
    const host: tsApi.LanguageServiceHost = {
      getScriptFileNames: () => [fixture],
      getScriptVersion: () => "1",
      getScriptSnapshot: (fileName) => {
        const text = ts.sys.readFile(fileName)
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text)
      },
      getCurrentDirectory: () => consumerDirectory,
      getCompilationSettings: () => parsed.options,
      getDefaultLibFileName: ts.getDefaultLibFilePath,
      fileExists: ts.sys.fileExists,
      readFile: ts.sys.readFile,
      readDirectory: ts.sys.readDirectory,
    }
    const service = ts.createLanguageService(host, ts.createDocumentRegistry())
    diagnostics = [
      ...service.getSyntacticDiagnostics(fixture),
      ...service.getSemanticDiagnostics(fixture),
    ].map((item) => normaliseDiagnostic(item, ts))
    getCompletions = (position) => service.getCompletionsAtPosition(fixture, position, {})
    close = () => service.dispose()
  } else {
    let nativeModulePath
    try {
      nativeModulePath = appRequire.resolve("typescript/unstable/sync")
    } catch (error) {
      assert.equal((error as NodeJS.ErrnoException).code, "ERR_PACKAGE_PATH_NOT_EXPORTED")
      // TS 7.0.2 and 7.1.2 ship the unstable sync API here but omit it from
      // package exports. The documented native API probe verified this fallback.
      nativeModulePath = join(dirname(tsPath), "..", "dist", "api", "sync", "api.js")
    }
    const { API } = await import(pathToFileURL(nativeModulePath).href)
    const api = new API({ cwd: consumerDirectory })
    const parameters = { openProjects: [configPath], openFiles: [fixture] }
    const is71 = version.startsWith("7.1.")
    const snapshot = is71 ? api.createSnapshot(parameters) : api.updateSnapshot(parameters)
    const project = snapshot.getDefaultProjectForFile(fixture)
    diagnostics = [
      ...project.program.getSyntacticDiagnostics(fixture),
      ...project.program.getSemanticDiagnostics(fixture),
    ].map((item) => normaliseDiagnostic(item, ts))
    const languageService = is71 ? project.languageService : project.checker
    getCompletions = (position) => languageService.getCompletionsAtPosition(fixture, position)
    close = () => {
      snapshot.dispose()
      api.close()
    }
  }

  try {
    const diagnosticCases: [string, string][] = [
      ["bound.find({ statuz", "inline misspelling"],
      ["bound.find(misspelledFilter)", "saved filter misspelling"],
      ['widenedFilter("paid")', "widened returned status"],
      ["grouped.match({ status", "field after grouping"],
      ["renamed.match({ _id", "field after renaming"],
      ["bound.aggregate().group(widenedGroup)", "widened saved group"],
      ['"shipping.postalCode": "10558"', "inline missing address condition"],
      ['"shipping.postalCode": "11527"', "saved missing address condition"],
      ['"shipping.postalCode": "10001"', "returned missing address condition"],
    ]
    const samples = diagnosticCases.map(([needle, label]) => ({
      label,
      ...assertAt(source, diagnostics, needle, label),
    }))
    assert.equal(
      diagnostics.length,
      samples.length,
      `unexpected editor diagnostics: ${JSON.stringify(diagnostics)}`,
    )
    for (const sample of samples.filter(({ label }) =>
      label.includes("missing address condition"),
    )) {
      assert.ok(
        sample.message.includes("Update path 'shipping.postalCode'"),
        `${version} ${sample.label} omits the nested update path: ${sample.message}`,
      )
      assert.ok(
        sample.message.includes("condition on 'shipping'"),
        `${version} ${sample.label} omits the required parent condition: ${sample.message}`,
      )
      assert.ok(
        !sample.message.includes("__mongoshape_nested_update_guard__"),
        `${version} ${sample.label} exposes an internal guard marker`,
      )
      assert.ok(
        !/Property .+ is missing/.test(sample.message),
        `${version} ${sample.label} reports a missing internal property: ${sample.message}`,
      )
    }

    const completionCases: [string, string[]][] = [
      ["inline", ["id", "customerId", "amount", "shipping"]],
      ["inlinePipeline", ["_id", "total"]],
      ["returnedPipeline", ["_id", "total"]],
      ["groupedSort", ["total"]],
      ["grouped", ["_id", "total"]],
      ["namedKeyChild", ['"_id.customer"', '"_id.state"']],
      ["projected", ["customerId", "total"]],
      ["renamed", ["customerId", "total"]],
      ["inferredQueryRow", ["_id", "total"]],
      ["copied", ["destination", '"destination.city"', '"destination.postalCode"']],
      ["arrayField", ["tags"]],
      ["updateOperator", ["$unset", "$inc", "$push", "$addToSet"]],
      ["updateOperatorSecond", ["$set", "$inc", "$push", "$addToSet"]],
      ["setPath", ["status"]],
      ["unsetPath", ["note"]],
      ["incPath", ["amount"]],
      ["pushPath", ["tags"]],
      ["addToSetPath", ["tags"]],
      ["addToSetValue", ["hot"]],
      ["insertChoice", ["open"]],
      ["arrayOperators", ["$all", "$size", "$exists", "$elemMatch"]],
      ["arrayChoice", ["sale", "vip"]],
      ["elementOperator", ["$elemMatch"]],
      ["elementField", ["country"]],
      ["elementFieldWithContainers", ["country", "priority"]],
      ["elementCondition", ["$ne", "$gt", "$in", "$nin", "$exists", "$not", "$regex", "$options"]],
      ["elementChoice", ["GR", "US"]],
      ["extremaDatePath", ["$placedAt"]],
      ["extremaAmountPath", ["$amount"]],
      ["unwoundElementField", ['"addresses.country"', '"addresses.priority"']],
      ["pushValue", ["sale"]],
      ["deleteOneFilter", ["id", "customerId", "shipping", "tags"]],
      ["deleteManyFilter", ["id", "customerId", "status", "shipping", "tags"]],
      ["lookupSchema", ["shopCustomers"]],
      ["lookupLocal", ["customerId"]],
      ["lookupForeign", ["code"]],
      ["reshapedLookupSchema", ["shopCustomers"]],
      ["reshapedLookupLocal", ["buyer"]],
      ["reshapedLookupForeign", ["code"]],
      ["reshapedLookupRow", ["buyer", "matches"]],
      ["reshapedLookupElement", ["displayName"]],
      ["reshapedLookupUnwound", ['"matches.displayName"', "id"]],
    ]
    const completions = []
    for (const [label, expected] of completionCases) {
      const position = completionPosition(sourceTemplate, label)
      const raw = getCompletions(position)
      const names = raw?.entries?.map((entry) => entry.name.replace(/\?$/, "")) ?? []
      for (const name of expected)
        assert.ok(names.includes(name), `${version} ${label} completions omit ${name}: ${names}`)
      const forbidden =
        label === "arrayOperators"
          ? ["$not", "$regex", "$options"]
          : label === "elementOperator"
            ? ["$contains", "$all", "$isNull", "postal_code"]
            : label === "elementField"
              ? ["postal_code", "$in", "$isNull"]
              : label === "elementFieldWithContainers"
                ? ["nested", "aliases", "$in", "$isNull"]
                : label === "unwoundElementField"
                  ? ["addresses", '"addresses.postal_code"']
                  : label === "pushValue"
                    ? ["open", "paid", "id"]
                    : label === "deleteOneFilter" || label === "deleteManyFilter"
                      ? ["customer_id", "postal_code", "insertOne"]
                      : label === "elementCondition"
                        ? ["$isNull"]
                        : label === "namedKeyChild"
                          ? ['"_id.customer_id"', "customerId", "status"]
                          : label === "grouped" || label === "groupedSort"
                            ? ["status", "customerId", "amount"]
                            : label === "renamed"
                              ? ["_id", "status"]
                              : label === "projected"
                                ? ["_id", "status", "amount"]
                                : label === "inferredQueryRow"
                                  ? ["amount", "status"]
                                  : label === "lookupSchema"
                                    ? ["orders", "customers"]
                                    : label === "lookupLocal"
                                      ? [
                                          "id",
                                          "code",
                                          "displayName",
                                          '"profile.label"',
                                          "customer_id",
                                        ]
                                      : label === "lookupForeign"
                                        ? [
                                            "id",
                                            "customerId",
                                            "customer_id",
                                            "displayName",
                                            '"profile.label"',
                                          ]
                                        : label === "reshapedLookupSchema"
                                          ? ["orders", "customers"]
                                          : label === "reshapedLookupLocal"
                                            ? [
                                                "id",
                                                "code",
                                                "displayName",
                                                "customerId",
                                                "customer_id",
                                              ]
                                            : label === "reshapedLookupForeign"
                                              ? [
                                                  "id",
                                                  "customerId",
                                                  "customer_id",
                                                  "displayName",
                                                  '"profile.label"',
                                                ]
                                              : label === "reshapedLookupRow"
                                                ? ["customerId", "status", "displayName"]
                                                : label === "reshapedLookupElement"
                                                  ? ["customer_code", "customerId"]
                                                  : label === "reshapedLookupUnwound"
                                                    ? ["matches", '"matches.customer_code"']
                                                    : []
      for (const name of forbidden)
        assert.ok(
          !names.includes(name),
          `${version} ${label} completions unexpectedly include ${name}`,
        )
      completions.push({
        context: label,
        count: names.length,
        names: names.filter((name) => expected.includes(name)),
      })
    }

    return {
      compiler: version,
      diagnostics: samples.map(({ label, ...diagnostic }) => ({
        label,
        ...readableDiagnostic(source, diagnostic),
      })),
      completions,
      elapsedMs: Math.round(performance.now() - started),
      manualReview: {
        required: true,
        fixture: "test/editor/editor.ts",
        cases: [
          "inline / saved / function-returned filters",
          "inline / saved / function-returned pipeline completions",
          "grouping and renamed key",
          "row fields from InferQueryRow",
          "copied address fields",
          "widened filter and group inputs",
          "missing parent condition",
          "$push value and delete filter suggestions",
          "binding scoped lookup schema and field suggestions",
        ],
        reviewRecord: ".scratch/mongodb-odm/release-37-editor-review.md",
      },
    }
  } finally {
    close()
  }
}
