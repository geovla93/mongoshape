import { randomUUID } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { TestProject } from "vitest/node"
import {
  dropExistingShop,
  installConsumer,
  installExistingShop,
  packConsumer,
} from "./installed-app.ts"

declare module "vitest" {
  export interface ProvidedContext {
    installed: {
      app: Awaited<ReturnType<typeof installConsumer>>
      shopApp: Awaited<ReturnType<typeof installExistingShop>>
      shopDatabaseName: string
    }
  }
}

export default async function setup({ vitest }: TestProject) {
  // Both projects run in the same Vitest invocation. Only the first owns cleanup.
  if (vitest.getProvidedContext().installed) return
  if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI to a test replica set")
  const directory = await mkdtemp(join(tmpdir(), "mongoshape-consumer-"))
  const shopDatabaseName = `mongoshape_existing_shop_${randomUUID().replaceAll("-", "")}`
  let seeded = false
  async function cleanup() {
    try {
      if (seeded) await dropExistingShop(directory, shopDatabaseName)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
  try {
    const tarball = await packConsumer(directory)
    const app = await installConsumer(directory, tarball)
    const shopApp = await installExistingShop(directory, shopDatabaseName, tarball)
    seeded = true
    vitest.provide("installed", { app, shopApp, shopDatabaseName })
    return cleanup
  } catch (error) {
    await cleanup()
    throw error
  }
}
