import { execFileSync } from "node:child_process"
import { cp, mkdir, readFile, realpath, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { delimiter, dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

function installDependencies(cwd) {
  execFileSync("pnpm", ["install", "--prefer-offline", "--no-frozen-lockfile"], {
    cwd,
    stdio: "inherit",
  })
}

function compilerOptions() {
  return process.env.MONGOSHAPE_MODULE_MODE === "bundler"
    ? { module: "ESNext", moduleResolution: "bundler" }
    : { module: "NodeNext", moduleResolution: "NodeNext" }
}

async function writeConsumerConfig(cwd) {
  const configPath = join(cwd, "tsconfig.json")
  const config = JSON.parse(await readFile(configPath, "utf8"))
  Object.assign(config.compilerOptions, compilerOptions())
  await writeFile(configPath, JSON.stringify(config, null, 2))
}

async function loadInstalledConsumer(cwd, manifest) {
  const installedManifest = await realpath(join(cwd, "node_modules", "mongoshape", "package.json"))
  const appRequire = createRequire(manifest)
  const driverPath = await realpath(join(cwd, "node_modules", "mongodb"))
  const driverPackage = JSON.parse(await readFile(join(driverPath, "package.json"), "utf8"))
  const typescriptPackage = JSON.parse(
    await readFile(join(cwd, "node_modules", "typescript", "package.json"), "utf8"),
  )
  const nodeTypesPackage = JSON.parse(
    await readFile(join(cwd, "node_modules", "@types", "node", "package.json"), "utf8"),
  )
  return {
    api: await import(pathToFileURL(join(cwd, "api.mjs")).href),
    consumerDirectory: cwd,
    metadata: JSON.parse(await readFile(installedManifest, "utf8")),
    installedPackage: JSON.parse(await readFile(manifest, "utf8")),
    driverVersion: driverPackage.version,
    typescriptVersion: typescriptPackage.version,
    nodeTypesVersion: nodeTypesPackage.version,
    installedManifest,
    appRequire,
    appDriver: appRequire.resolve("mongodb"),
    packageDriver: createRequire(installedManifest).resolve("mongodb"),
  }
}

async function snapshotDriver(cwd) {
  const packagePath = await realpath(join(cwd, "node_modules", "mongodb"))
  const packageJson = JSON.parse(await readFile(join(packagePath, "package.json"), "utf8"))
  return { packagePath, version: packageJson.version }
}

function compileConsumer(cwd) {
  const tsc = join(cwd, "node_modules", ".bin", "tsc")
  const env = {
    ...process.env,
    PATH: [dirname(process.execPath), process.env.PATH].filter(Boolean).join(delimiter),
  }
  execFileSync(tsc, ["--project", "tsconfig.json"], { cwd, env, stdio: "inherit" })
}

function createConsumerCompiler(cwd) {
  let compiled = false
  let compilationCount = 0

  return {
    compile() {
      if (compiled) return
      compileConsumer(cwd)
      compilationCount += 1
      compiled = true
    },
    getCompilationCount() {
      return compilationCount
    },
  }
}

function runConsumer(cwd, fileName) {
  execFileSync(process.execPath, [`dist/${fileName}.js`], { cwd, stdio: "inherit" })
}

export async function packConsumer(directory) {
  if (process.env.MONGOSHAPE_RELEASE_TARBALL) return process.env.MONGOSHAPE_RELEASE_TARBALL
  const tarball = "mongoshape.tgz"
  execFileSync("pnpm", ["pack", "--out", join(directory, tarball)], {
    cwd: join(import.meta.dirname, ".."),
    stdio: "inherit",
  })
  return join(directory, tarball)
}

export async function installConsumer(directory, tarballPath) {
  const cwd = join(directory, "app")
  await mkdir(cwd)
  await cp(join(import.meta.dirname, "consumer"), cwd, { recursive: true })
  await writeConsumerConfig(cwd)
  const manifest = join(cwd, "package.json")
  const nodeMajor = process.versions.node.split(".")[0]
  const packageJson = {
    name: "mongoshape-consumer-check",
    private: true,
    type: "module",
    dependencies: {
      mongodb: process.env.MONGOSHAPE_DRIVER_VERSION ?? "8.0.0",
      mongoshape: `file:${tarballPath}`,
    },
    devDependencies: {
      typescript: process.env.MONGOSHAPE_TYPESCRIPT_VERSION ?? "5.9.3",
      "@types/node": process.env.MONGOSHAPE_NODE_TYPES_VERSION ?? `^${nodeMajor}.0.0`,
    },
  }
  await writeFile(manifest, JSON.stringify(packageJson))
  // This fresh application has no lockfile, including when running under CI.
  installDependencies(cwd)

  const consumer = await loadInstalledConsumer(cwd, manifest)
  const { compile, getCompilationCount } = createConsumerCompiler(cwd)
  return {
    ...consumer,
    getCompilationCount,
    runLookup() {
      compile()
      runConsumer(cwd, "lookup")
    },
    runPaidOrders() {
      compile()
      runConsumer(cwd, "paid-orders")
    },
  }
}

export async function installExistingShop(directory, databaseName, tarballPath) {
  const cwd = join(directory, "existing-shop")
  await mkdir(cwd)
  await cp(join(import.meta.dirname, "consumer"), cwd, { recursive: true })
  await writeConsumerConfig(cwd)
  const manifest = join(cwd, "package.json")
  const packageJson = {
    name: "mongoshape-existing-shop",
    private: true,
    type: "module",
    dependencies: { mongodb: process.env.MONGOSHAPE_DRIVER_VERSION ?? "8.0.0" },
    devDependencies: {
      typescript: process.env.MONGOSHAPE_TYPESCRIPT_VERSION ?? "5.9.3",
      "@types/node":
        process.env.MONGOSHAPE_NODE_TYPES_VERSION ?? `^${process.versions.node.split(".")[0]}.0.0`,
    },
  }
  await writeFile(manifest, JSON.stringify(packageJson))
  installDependencies(cwd)

  try {
    // Seed the shop while the application has only its original driver dependency.
    execFileSync(process.execPath, ["shop-direct.mjs"], {
      cwd,
      env: { ...process.env, SHOP_DATABASE: databaseName },
      stdio: "inherit",
    })
    const driverBefore = await snapshotDriver(cwd)
    packageJson.dependencies.mongoshape = `file:${tarballPath}`
    await writeFile(manifest, JSON.stringify(packageJson))
    installDependencies(cwd)

    const consumer = await loadInstalledConsumer(cwd, manifest)
    const driverAfter = await snapshotDriver(cwd)
    const appDriverPath = await realpath(consumer.appDriver)
    const packageDriverPath = await realpath(consumer.packageDriver)
    execFileSync(process.execPath, ["shop-direct.mjs", "--verify"], {
      cwd,
      env: { ...process.env, SHOP_DATABASE: databaseName },
      stdio: "inherit",
    })
    const { compile, getCompilationCount } = createConsumerCompiler(cwd)
    return {
      ...consumer,
      getCompilationCount,
      appPackage: JSON.parse(await readFile(manifest, "utf8")),
      driverBefore,
      driverAfter,
      appDriverPath,
      packageDriverPath,
      runLookup() {
        compile()
      },
      runPaidOrders() {
        compile()
        runConsumer(cwd, "paid-orders")
      },
    }
  } catch (error) {
    execFileSync(process.execPath, ["shop-direct.mjs", "--drop"], {
      cwd,
      env: { ...process.env, SHOP_DATABASE: databaseName },
      stdio: "inherit",
    })
    throw error
  }
}

export async function dropExistingShop(directory, databaseName) {
  execFileSync(process.execPath, ["shop-direct.mjs", "--drop"], {
    cwd: join(directory, "existing-shop"),
    env: { ...process.env, SHOP_DATABASE: databaseName },
    stdio: "inherit",
  })
}
