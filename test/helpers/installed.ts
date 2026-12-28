import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { inject } from "vitest"

export const { app, shopApp, shopDatabaseName } = inject("installed")

// Always load the installed package and its own peer driver together.
const entry = pathToFileURL(join(shopApp.consumerDirectory, "dist/api.js"))
export const api: typeof import("../consumer/api.js") = await import(/* @vite-ignore */ entry.href)
export const orders = api.collection("orders", {
  id: api.objectId("_id"),
  customerId: api.string("customer_id"),
  amount: api.number(),
})
