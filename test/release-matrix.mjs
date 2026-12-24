import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
const compilers = ["5.9.3", "6.0.3", "7.0.2", "7.1.2"]
const drivers = ["7.10.1", "8.0.0"]
const minimumDrivers = ["7.6.0", "8.0.0"]
const nodeTypes = { 22: "22.20.8", 24: "24.19.5", 26: "26.6.12" }
const modules = ["nodenext", "bundler"]
const nodeLines = ["22", "24", "26"]
const serverLines = ["8_0", "8_3", "9_0"]
const latestNode = { 22: "22.24.0", 24: "24.24.0", 26: "26.15.1" }
const latestServer = { "8_0": "8.0.40", "8_3": "8.3.18", "9_0": "9.0.9" }
const matrixSpec = {
  compilers,
  drivers,
  minimumDrivers,
  modules,
  latestNode,
  latestServer,
  nodeTypes,
}
const expectedRows = [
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

const resume = selected.has("--resume")
if (
  [...selected].some(
    (arg) => !["--all", "--types", "--runtime", "--minimum", "--resume"].includes(arg),
  )
) {
  throw new Error("Use only --types, --runtime, --minimum, --resume or --all")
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
  execFileSync("corepack", ["pnpm", "pack", "--out", artifact], { cwd: root, stdio: "inherit" })
const tarballHash = createHash("sha256")
  .update(await readFile(artifact))
  .digest("hex")
let results = {
  artifact: { name: "mongoshape.tgz", sha256: tarballHash },
  matrixSpec,
  scope: [],
  startedAt: new Date().toISOString(),
  rows: [],
}
if (resume) {
  results = JSON.parse(await readFile(resultsPath, "utf8"))
  if (results.artifact?.sha256 !== tarballHash)
    throw new Error("resume tarball hash does not match the saved evidence")
  if (results.matrixSpec && JSON.stringify(results.matrixSpec) !== JSON.stringify(matrixSpec))
    throw new Error("resume matrix version pins differ from the saved evidence")
  for (const existing of results.rows) {
    const expected = expectedRows.find(
      (row) =>
        row.suite === existing.suite &&
        row.node === nodeLineOf(existing) &&
        row.typescript === existing.typescript &&
        row.module === existing.module &&
        row.driver === existing.driver &&
        row.server === serverLineOf(existing),
    )
    if (!expected) throw new Error("resume ledger contains a row outside the pinned matrix")
    assertPassedResult(expected, existing)
    if (existing.command?.[0] === "node" && existing.command?.[1] === "run")
      existing.command = ["node", "node_modules/vitest/vitest.mjs", ...existing.command.slice(1)]
  }
  const keys = results.rows.map((row) =>
    [row.suite, nodeLineOf(row), row.typescript, row.module, row.driver, serverLineOf(row)].join(
      "/",
    ),
  )
  if (new Set(keys).size !== keys.length) throw new Error("resume ledger contains duplicate rows")
  const completePriorScope = expectedRows.every((expected) =>
    results.rows.some(
      (row) =>
        row.suite === expected.suite &&
        nodeLineOf(row) === expected.node &&
        row.typescript === expected.typescript &&
        row.module === expected.module &&
        row.driver === expected.driver &&
        serverLineOf(row) === expected.server,
    ),
  )
  results.matrixSpec = matrixSpec
  results.scope = [
    ...new Set([
      ...(results.scope ?? (completePriorScope ? ["--all"] : [])),
      ...[...selected].filter((arg) => arg !== "--resume"),
    ]),
  ].sort()
  results.continuedAt = new Date().toISOString()
} else {
  results.scope = runAll ? ["--all"] : [...selected].sort()
}

function nodeFor(line) {
  return process.env[`MONGOSHAPE_NODE_${line}_BIN`]
}

function uriFor(line) {
  return process.env[`MONGOSHAPE_MONGO_${line}_URI`]
}

function nodeLineOf(row) {
  return row.nodeLine ?? String(row.node).split(".")[0]
}

function serverLineOf(row) {
  if (row.suite === "consumer") return undefined
  if (row.serverLine !== undefined || row.suite === "minimum") return row.serverLine ?? row.server
  return typeof row.server === "string" && row.server.includes(".")
    ? row.server.split(".").slice(0, 2).join("_")
    : row.server
}

function assertPassedResult(expected, result) {
  if (result.status !== "passed") return
  const expectedServer =
    expected.suite === "minimum" ? "8.0.0" : latestServer[expected.server ?? "8_0"]
  const versions = result.versions
  const expectedPassedTests = expected.suite === "consumer" ? 1 : 173
  if (
    result.node !== latestNode[expected.node] ||
    result.server !== expectedServer ||
    versions?.node !== latestNode[expected.node] ||
    versions?.typescript !== expected.typescript ||
    versions?.nodeTypes !== nodeTypes[expected.node] ||
    versions?.module !== expected.module ||
    versions?.freshDriver !== expected.driver ||
    versions?.shopDriverBefore !== expected.driver ||
    versions?.shopDriverAfter !== expected.driver ||
    versions?.peerRange !== "^7.6.0 || ^8.0.0" ||
    versions?.engineRange !== "^22.24.0 || ^24.0.0 || ^26.0.0" ||
    !versions?.editor ||
    !result.execution?.some((line) => line.includes(`${expectedPassedTests} passed`))
  )
    throw new Error("saved passed row does not match the pinned installed components")
}

function safeLines(text, uri) {
  return text
    .replaceAll(uri, "<replica-set>")
    .split("\n")
    .filter((line) => /error TS\d+|Error:|Test Files|Tests  /.test(line))
    .slice(-20)
    .map((line) =>
      line.replace(/(?:\/private\/tmp|\/private\/var\/folders|\/Users\/)[^\s:]*/g, "<path>"),
    )
}

async function runRow(row, nodeBin, config = {}) {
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
  const index = results.rows.findIndex(
    (existing) =>
      existing.suite === row.suite &&
      nodeLineOf(existing) === row.node &&
      existing.typescript === row.typescript &&
      existing.module === row.module &&
      existing.driver === row.driver &&
      serverLineOf(existing) === row.server,
  )
  const previous = index < 0 ? undefined : results.rows[index]
  if (resume && previous?.status === "passed") {
    console.log(`[matrix] retained passed: ${label}`)
    return
  }
  const attempts =
    previous?.attempts ??
    (previous
      ? [{ status: previous.status, failure: previous.failure, diagnostics: previous.diagnostics }]
      : [])
  const save = (result) => {
    attempts.push({
      status: result.status,
      failure: result.failure,
      missing: result.missing,
      diagnostics: result.diagnostics,
      at: new Date().toISOString(),
    })
    result.nodeLine = row.node
    result.serverLine = row.server
    result.attempts = attempts
    if (index < 0) results.rows.push(result)
    else results.rows[index] = result
  }
  console.log(`[matrix] ${label}`)
  const missing = []
  if (!nodeBin) missing.push(`MONGOSHAPE_NODE_${row.node}_BIN`)
  if (!config.uri) missing.push(config.uriName)
  if (!config.expectedServer) missing.push("expected MongoDB Server version")
  if (missing.length > 0) {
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
      [join(root, "test/probe-server.mjs"), config.expectedServer],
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
      args.push("-t", "runs the compiled paid-order example in both installed applications")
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
  } catch (error) {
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
    expectedNode: row.suite === "minimum" ? "22.24.0" : latestNode[row.node],
    expectedServer: row.suite === "minimum" ? "8.0.0" : latestServer[row.server ?? "8_0"],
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
const rowsToCheck =
  runAll || (resume && results.scope?.includes("--all")) ? expectedRows : selectedRows
const failed = rowsToCheck.filter((expected) => {
  const nodeRow = results.rows.find(
    (row) =>
      row.suite === expected.suite &&
      nodeLineOf(row) === expected.node &&
      row.typescript === expected.typescript &&
      row.module === expected.module &&
      row.driver === expected.driver &&
      serverLineOf(row) === expected.server,
  )
  return nodeRow?.status !== "passed"
})
console.log(
  `Release matrix: ${rowsToCheck.length} checked rows, ${failed.length} not passed; artifact sha256 ${tarballHash}`,
)
console.log(`Evidence: ${resultsPath}`)
if (failed.length > 0) process.exitCode = 1
