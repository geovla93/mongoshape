import { mkdtemp, mkdir, cp, readFile, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { spawnSync } from "node:child_process"
import process from "node:process"

const repo = resolve(import.meta.dirname, "..")
const consumerSource = join(repo, "test", "consumer")
const packageMetadata = JSON.parse(await readFile(join(repo, "package.json"), "utf8"))
const temporary = await mkdtemp(join(tmpdir(), "mongoshape-consumer-"))

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? repo,
    env: { ...process.env, ...options.env },
    encoding: "utf8",
    stdio: "inherit",
  })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")} failed with exit ${result.status}`)
}

try {
  const archiveName = `${packageMetadata.name}-${packageMetadata.version}.tgz`
  run("npm", ["pack", "--pack-destination", temporary])
  const tarball = join(temporary, archiveName)
  const app = join(temporary, "app")
  await mkdir(app)
  await cp(consumerSource, app, { recursive: true })
  const nodeMajor = process.versions.node.split(".")[0]
  const manifest = {
    name: "mongoshape-consumer-check",
    private: true,
    type: "module",
    dependencies: { mongodb: "^8.0.0", [packageMetadata.name]: `file:${tarball}` },
    devDependencies: { typescript: "5.9.3", "@types/node": `^${nodeMajor}.0.0` },
  }
  await writeFile(join(app, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`)
  run("npm", ["install", "--prefer-offline", "--fetch-retries=1", "--no-audit", "--no-fund"], {
    cwd: app,
  })

  const installedPackage = join(app, "node_modules", packageMetadata.name, "package.json")
  const metadata = JSON.parse(await readFile(installedPackage, "utf8"))
  if (metadata.engines?.node !== "^22.24.0 || ^24.0.0 || ^26.0.0")
    throw new Error(`Unexpected Node engine range: ${metadata.engines?.node}`)
  if (metadata.peerDependencies?.mongodb !== "^7.6.0 || ^8.0.0")
    throw new Error(`Unexpected mongodb peer range: ${metadata.peerDependencies?.mongodb}`)

  const appRequire = createRequire(join(app, "package.json"))
  const packageRequire = createRequire(installedPackage)
  if (appRequire.resolve("mongodb") !== packageRequire.resolve("mongodb"))
    throw new Error("MongoShape and application resolve different mongodb installations")
  run(process.execPath, [appRequire.resolve("typescript/bin/tsc"), "--project", "tsconfig.json"], {
    cwd: app,
  })
  run(process.execPath, ["dist/lookup.js"], { cwd: app })
  run(process.execPath, ["acceptance.mjs"], { cwd: app })
  run("npm", ["ls", "mongodb", "--all"], { cwd: app })
} finally {
  await rm(temporary, { recursive: true, force: true })
}
