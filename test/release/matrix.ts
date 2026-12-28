import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "../..")
const compilers = ["5.9.3", "6.0.3", "7.0.2", "7.1.2"]
const drivers = ["7.10.1", "8.0.0"]
const minimumDrivers = ["7.6.0", "8.0.0"]
const nodeTypes: Record<string, string> = { 22: "22.20.8", 24: "24.19.5", 26: "26.6.12" }
const modules = ["nodenext", "bundler"]
const nodeLines = ["22", "24", "26"]
const serverLines = ["8_0", "8_3", "9_0"]
const latestNode: Record<string, string> = { 22: "22.24.0", 24: "24.24.0", 26: "26.15.1" }
const latestServer: Record<string, string> = { "8_0": "8.0.40", "8_3": "8.3.18", "9_0": "9.0.9" }
const matrixSpec = {
  compilers,
  drivers,
  minimumDrivers,
  modules,
  latestNode,
  latestServer,
  nodeTypes,
}
type Row = {
  suite: string
  node: string
  typescript: string
  module: string
  driver: string
  server?: string
  serverLine?: string | undefined
  nodeLine?: string
}
type Attempt = {
  status: "passed" | "failed" | "blocked"
  missing?: string[]
  failure?: string
  diagnostics?: string[]
}
type Result = Row &
  Attempt & {
    attempts?: (Attempt & { at: string })[]
    replicaSet?: string
    command?: string[]
    execution?: string[]
    versions?: unknown
  }
const expectedRows: Row[] = [
  ...compilers.flatMap((typescript) =>
    modules.flatMap((module) =>
      drivers.map((driver) => ({ suite: "consumer", node: "26", typescript, module, driver })),
    ),
  ),
  ...nodeLines.flatMap((node) =>
    drivers.flatMap((driver) =>
      serverLines.map((server) => ({
        suite: "runtime",
        node,
        typescript: "5.9.3",
        module: "nodenext",
        driver,
        server,
      })),
    ),
  ),
  ...minimumDrivers.map((driver) => ({
    suite: "minimum",
    node: "22",
    typescript: "5.9.2",
    module: "nodenext",
    driver,
    server: "8.0.0",
  })),
]
const selected = new Set(process.argv.slice(2))
const runAll = selected.size === 0 || selected.has("--all")
const runTypes = runAll || selected.has("--types")
const runRuntime = runAll || selected.has("--runtime")
const runMinimum = runAll || selected.has("--minimum")

if ([...selected].some((arg) => !["--all", "--types", "--runtime", "--minimum"].includes(arg))) {
  throw new Error("Use only --types, --runtime, --minimum or --all")
}

const workspace = await mkdtemp(join(tmpdir(), "mongoshape-release-matrix-"))
const artifact = resolve(
  process.env.MONGOSHAPE_RELEASE_TARBALL ?? join(workspace, "mongoshape.tgz"),
)
const resultsPath = resolve(
  process.env.MONGOSHAPE_RELEASE_RESULTS ??
    join(root, ".scratch/mongodb-odm/release-37-results.json"),
)
await mkdir(dirname(resultsPath), { recursive: true })
if (!process.env.MONGOSHAPE_RELEASE_TARBALL)
  execFileSync("pnpm", ["pack", "--out", artifact], { cwd: root, stdio: "inherit" })
const tarballHash = createHash("sha256")
  .update(await readFile(artifact))
  .digest("hex")
const results = {
  artifact: { name: "mongoshape.tgz", sha256: tarballHash },
  matrixSpec,
  scope: runAll ? ["--all"] : [...selected].sort(),
  startedAt: new Date().toISOString(),
  rows: [] as Result[],
  finishedAt: undefined as string | undefined,
}

function nodeFor(line: string) {
  return process.env[`MONGOSHAPE_NODE_${line}_BIN`]
}

function uriFor(line: string) {
  return process.env[`MONGOSHAPE_MONGO_${line}_URI`]
}

function nodeLineOf(row: Row) {
  return row.nodeLine ?? String(row.node).split(".")[0]
}

function rowKey(row: Row) {
  return [
    row.suite,
    nodeLineOf(row),
    row.typescript,
    row.module,
    row.driver,
    row.suite === "consumer" ? undefined : serverLineOf(row),
  ].join("/")
}

function serverLineOf(row: Row) {
  if (row.suite === "consumer") return undefined
  if (row.serverLine !== undefined || row.suite === "minimum") return row.serverLine ?? row.server
  return typeof row.server === "string" && row.server.includes(".")
    ? row.server.split(".").slice(0, 2).join("_")
    : row.server
}

function safeLines(text: string, uri: string) {
  return text
    .replaceAll(uri, "<replica-set>")
    .split("\n")
    .filter((line) => /error TS\d+|Error:|Test Files|Tests  /.test(line))
    .slice(-20)
    .map((line) =>
      line.replace(/(?:\/private\/tmp|\/private\/var\/folders|\/Users\/)[^\s:]*/g, "<path>"),
    )
}

async function runRow(
  row: Row,
  nodeBin: string | undefined,
  config: {
    uri: string | undefined
    uriName: string
    expectedServer: string
    expectedNode: string
  },
) {
  const label = [
    row.suite,
    `node${row.node}`,
    `ts${row.typescript}`,
    row.module,
    `driver${row.driver}`,
    row.server,
  ]
    .filter(Boolean)
    .join(" / ")
  const save = (result: Result) => {
    result.attempts = [
      {
        status: result.status,
        ...(result.failure && { failure: result.failure }),
        ...(result.missing && { missing: result.missing }),
        ...(result.diagnostics && { diagnostics: result.diagnostics }),
        at: new Date().toISOString(),
      },
    ]
    result.nodeLine = row.node
    result.serverLine = row.server
    results.rows.push(result)
  }
  console.log(`[matrix] ${label}`)
  const missing = []
  if (!nodeBin) missing.push(`MONGOSHAPE_NODE_${row.node}_BIN`)
  if (!config.uri) missing.push(config.uriName)
  if (!config.expectedServer) missing.push("expected MongoDB Server version")
  if (!nodeBin || !config.uri || !config.expectedServer) {
    save({ ...row, status: "blocked", missing })
    console.log(`[matrix] blocked: missing ${missing.join(", ")}`)
    return
  }
  try {
    const versionReport = join(workspace, `versions-${results.rows.length + 1}.json`)
    const nodeVersion = execFileSync(nodeBin, ["--version"], { encoding: "utf8" })
      .trim()
      .replace(/^v/, "")
    if (nodeVersion !== config.expectedNode)
      throw new Error(`expected Node ${config.expectedNode}, got ${nodeVersion}`)
    const serverVersion = execFileSync(
      nodeBin,
      [join(root, "test/release/probe-server.ts"), config.expectedServer],
      { cwd: root, env: { ...process.env, MONGODB_URI: config.uri }, encoding: "utf8" },
    )
    const server = JSON.parse(serverVersion.trim())
    const env = {
      ...process.env,
      MONGODB_URI: config.uri,
      MONGOSHAPE_RELEASE_TARBALL: artifact,
      MONGOSHAPE_DRIVER_VERSION: row.driver,
      MONGOSHAPE_TYPESCRIPT_VERSION: row.typescript,
      MONGOSHAPE_NODE_TYPES_VERSION: nodeTypes[row.node],
      MONGOSHAPE_MODULE_MODE: row.module,
      MONGOSHAPE_RELEASE_VERSION_FILE: versionReport,
    }
    const args = [join(root, "node_modules/vitest/vitest.mjs"), "run"]
    if (row.suite === "consumer")
      args.push(
        "--project",
        "package",
        "installation.test.ts",
        "-t",
        "runs the compiled paid-order example in both installed applications",
      )
    const output = execFileSync(nodeBin, args, {
      cwd: root,
      env,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    })
    const versions = JSON.parse(await readFile(versionReport, "utf8"))
    const execution = output.split("\n").filter((line) => /Test Files|Tests  |Duration/.test(line))
    save({
      ...row,
      node: nodeVersion,
      server: server.version,
      replicaSet: server.setName,
      status: "passed",
      command: ["node", "node_modules/vitest/vitest.mjs", ...args.slice(1)],
      execution,
      versions,
    })
    console.log(`[matrix] passed: ${label}`)
  } catch (cause) {
    const error = cause as Error & { status?: number | null; stdout?: Buffer; stderr?: Buffer }
    const detail = error.message
      .replace(/^Command failed: [^\n]*/m, "child command failed")
      .replace(/(?:\/private\/tmp|\/private\/var\/folders|\/Users\/)[^\s:]*/g, "<path>")
    save({
      ...row,
      status: "failed",
      failure:
        error.status === null || error.status === undefined ? detail : `exit ${error.status}`,
      diagnostics: safeLines(
        `${error.stdout?.toString() ?? ""}\n${error.stderr?.toString() ?? ""}\n${detail}`,
        config.uri,
      ),
    })
    console.log(`[matrix] failed: ${label}`)
  } finally {
    await writeFile(resultsPath, JSON.stringify(results, null, 2))
  }
}

for (const row of expectedRows) {
  if (row.suite === "consumer" && !runTypes) continue
  if (row.suite === "runtime" && !runRuntime) continue
  if (row.suite === "minimum" && !runMinimum) continue
  const uriName =
    row.suite === "minimum"
      ? "MONGOSHAPE_MONGO_8_0_MIN_URI"
      : `MONGOSHAPE_MONGO_${row.server ?? "8_0"}_URI`
  await runRow(row, nodeFor(row.node), {
    uri: row.suite === "minimum" ? process.env[uriName] : uriFor(row.server ?? "8_0"),
    uriName,
    expectedNode: row.suite === "minimum" ? "22.24.0" : latestNode[row.node]!,
    expectedServer: row.suite === "minimum" ? "8.0.0" : latestServer[row.server ?? "8_0"]!,
  })
}

results.finishedAt = new Date().toISOString()
await writeFile(resultsPath, JSON.stringify(results, null, 2))
const selectedRows = expectedRows.filter(
  (row) =>
    (row.suite === "consumer" && runTypes) ||
    (row.suite === "runtime" && runRuntime) ||
    (row.suite === "minimum" && runMinimum),
)
const rowsToCheck = runAll ? expectedRows : selectedRows
const resultsByKey = new Map(results.rows.map((row) => [rowKey(row), row]))
const failed = rowsToCheck.filter(
  (expected) => resultsByKey.get(rowKey(expected))?.status !== "passed",
)
console.log(
  `Release matrix: ${rowsToCheck.length} checked rows, ${failed.length} not passed; artifact sha256 ${tarballHash}`,
)
console.log(`Evidence: ${resultsPath}`)
if (failed.length > 0) process.exitCode = 1
