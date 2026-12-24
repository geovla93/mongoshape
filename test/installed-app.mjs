import { execFileSync } from "node:child_process"
import { cp, mkdir, readFile, realpath, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

export async function packConsumer(directory) {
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
  const manifest = join(cwd, "package.json")
  const nodeMajor = process.versions.node.split(".")[0]
  const packageJson = {
    name: "mongoshape-consumer-check",
    private: true,
    type: "module",
    dependencies: { mongodb: "^8.0.0", mongoshape: `file:${tarballPath}` },
    devDependencies: { typescript: "5.9.3", "@types/node": `^${nodeMajor}.0.0` },
  }
  await writeFile(manifest, JSON.stringify(packageJson))
  // This fresh application has no lockfile, including when running under CI.
  execFileSync("pnpm", ["install", "--prefer-offline", "--no-frozen-lockfile"], {
    cwd,
    stdio: "inherit",
  })

  // Follow pnpm's symlink so the peer check resolves from the installed package.
  const installedManifest = await realpath(join(cwd, "node_modules", "mongoshape", "package.json"))
  const appRequire = createRequire(manifest)
  return {
    api: await import(pathToFileURL(join(cwd, "api.mjs")).href),
    consumerDirectory: cwd,
    metadata: JSON.parse(await readFile(installedManifest, "utf8")),
    appDriver: appRequire.resolve("mongodb"),
    packageDriver: createRequire(installedManifest).resolve("mongodb"),
    runLookup() {
      const tsc = appRequire.resolve("typescript/bin/tsc")
      execFileSync(process.execPath, [tsc, "--project", "tsconfig.json"], { cwd, stdio: "inherit" })
      execFileSync(process.execPath, ["dist/lookup.js"], { cwd, stdio: "inherit" })
    },
  }
}

export async function installExistingShop(directory, databaseName, tarballPath) {
  const cwd = join(directory, "existing-shop")
  await mkdir(cwd)
  await cp(join(import.meta.dirname, "consumer"), cwd, { recursive: true })
  const manifest = join(cwd, "package.json")
  const packageJson = {
    name: "mongoshape-existing-shop",
    private: true,
    type: "module",
    dependencies: { mongodb: "8.0.0" },
    devDependencies: {
      typescript: "5.9.3",
      "@types/node": `^${process.versions.node.split(".")[0]}.0.0`,
    },
  }
  await writeFile(manifest, JSON.stringify(packageJson))
  execFileSync("pnpm", ["install", "--prefer-offline", "--no-frozen-lockfile"], {
    cwd,
    stdio: "inherit",
  })

  try {
    // This child process has only MongoDB installed and seeds the shop before the tarball exists.
    execFileSync(process.execPath, ["shop-direct.mjs"], {
      cwd,
      env: { ...process.env, SHOP_DATABASE: databaseName },
      stdio: "inherit",
    })
    const appRequire = createRequire(manifest)
    const driverPathBefore = appRequire.resolve("mongodb")
    const driverVersionBefore = JSON.parse(
      await readFile(join(dirname(dirname(driverPathBefore)), "package.json"), "utf8"),
    ).version
    packageJson.dependencies.mongoshape = `file:${tarballPath}`
    await writeFile(manifest, JSON.stringify(packageJson))
    execFileSync("pnpm", ["install", "--prefer-offline", "--no-frozen-lockfile"], {
      cwd,
      stdio: "inherit",
    })

    const installedManifest = await realpath(
      join(cwd, "node_modules", "mongoshape", "package.json"),
    )
    execFileSync(process.execPath, ["shop-direct.mjs", "--verify"], {
      cwd,
      env: { ...process.env, SHOP_DATABASE: databaseName },
      stdio: "inherit",
    })
    return {
      api: await import(pathToFileURL(join(cwd, "api.mjs")).href),
      consumerDirectory: cwd,
      metadata: JSON.parse(await readFile(installedManifest, "utf8")),
      appPackage: JSON.parse(await readFile(manifest, "utf8")),
      appDriver: appRequire.resolve("mongodb"),
      packageDriver: createRequire(installedManifest).resolve("mongodb"),
      driverPathBefore,
      driverVersionBefore,
      driverVersionAfter: JSON.parse(
        await readFile(
          join(dirname(dirname(appRequire.resolve("mongodb"))), "package.json"),
          "utf8",
        ),
      ).version,
      runLookup() {
        const tsc = appRequire.resolve("typescript/bin/tsc")
        execFileSync(process.execPath, [tsc, "--project", "tsconfig.json"], {
          cwd,
          stdio: "inherit",
        })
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
