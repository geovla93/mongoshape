import { execFileSync } from "node:child_process"
import { cp, mkdir, readFile, realpath, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

export async function installConsumer(directory) {
  const tarball = "mongoshape.tgz"
  execFileSync("pnpm", ["pack", "--out", join(directory, tarball)], {
    cwd: join(import.meta.dirname, ".."),
    stdio: "inherit",
  })

  const cwd = join(directory, "app")
  await mkdir(cwd)
  await cp(join(import.meta.dirname, "consumer"), cwd, { recursive: true })
  const manifest = join(cwd, "package.json")
  const nodeMajor = process.versions.node.split(".")[0]
  const packageJson = {
    name: "mongoshape-consumer-check",
    private: true,
    type: "module",
    dependencies: { mongodb: "^8.0.0", mongoshape: `file:../${tarball}` },
    devDependencies: { typescript: "5.9.3", "@types/node": `^${nodeMajor}.0.0` },
  }
  await writeFile(manifest, JSON.stringify(packageJson))
  // This fresh application has no lockfile, including when running under CI.
  execFileSync("pnpm", ["install", "--prefer-offline", "--no-frozen-lockfile"], { cwd })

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
