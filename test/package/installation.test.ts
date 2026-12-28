import { it, expect } from "vitest"
import { writeFile } from "node:fs/promises"
import { app, shopApp } from "../helpers/installed.ts"
import { runConsumer } from "../helpers/installed-app.ts"
import { verifyEditor } from "../helpers/release-editor.ts"

it("declares the supported versions and shares the application's driver", () => {
  expect(shopApp.metadata.engines.node).toBe("^22.24.0 || ^24.0.0 || ^26.0.0")
  expect(shopApp.metadata.peerDependencies.mongodb).toBe("^7.6.0 || ^8.0.0")
  expect(shopApp.packageDriverPath).toBe(shopApp.appDriverPath)
})

it("compiles the strict TypeScript fixtures and runs the emitted lookup in Node", () => {
  runConsumer(app.consumerDirectory, "lookup")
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
  expect(shopApp.installedPackage.dependencies.mongodb).toBe(expectedDriver)
  expect(shopApp.typescriptVersion).toBe(expectedTypescript)
  if (expectedNodeTypes) expect(shopApp.nodeTypesVersion).toBe(expectedNodeTypes)
  expect(shopApp.nodeTypesVersion.split(".")[0]).toBe(nodeMajor)
  runConsumer(app.consumerDirectory, "paid-orders")
  runConsumer(shopApp.consumerDirectory, "paid-orders")
  expect(app.compilationCount).toBe(1)
  expect(shopApp.compilationCount).toBe(1)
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
