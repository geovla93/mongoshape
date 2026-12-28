import type { CommandStartedEvent, Db } from "mongodb"
import { afterAll, beforeAll, beforeEach, expect, vi } from "vitest"
import { api, orders } from "./installed.ts"

export function bind(db: Db) {
  return api.mongoshape(db, { schema: { shopOrders: orders } }).shopOrders
}

export async function validationError(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    if (!(error instanceof api.MongoShapeValidationError)) throw error
    return error
  }
  throw new Error("Expected a MongoShapeValidationError")
}

export function useDatabase() {
  const client = new api.MongoClient(process.env.MONGODB_URI!, { monitorCommands: true })
  const commands: CommandStartedEvent[] = []
  const databases: Db[] = []
  function createDatabase() {
    const database = client.db(`mongoshape_${new api.ObjectId().toHexString()}`)
    databases.push(database)
    return database
  }
  const first = createDatabase()
  const id = new api.ObjectId()
  beforeAll(async () => {
    await client.connect()
    const hello = await client.db("admin").command({ hello: 1 })
    expect(hello.setName).toBeTruthy()
    client.on("commandStarted", (event) => commands.push(event))
  })
  afterAll(async () => {
    try {
      await Promise.all(databases.map((database) => database.dropDatabase()))
    } finally {
      await client.close()
    }
  })
  beforeEach(() => {
    commands.length = 0
  })
  return { client, first, id, commands, createDatabase }
}

export function useOrders() {
  const fixture = useDatabase()
  const { first, id } = fixture
  const second = fixture.createDatabase()
  const malformedId = new api.ObjectId()
  const missingFieldId = new api.ObjectId()

  beforeAll(async () => {
    await first.collection("orders").insertMany([
      { _id: id, customer_id: "c1", amount: 65, unmodeled: "keep me" },
      { _id: malformedId, customer_id: "c2", amount: "private-value" },
      { _id: missingFieldId, customerId: "stale-spelling", amount: 12 },
    ])
    await second.collection("orders").insertOne({ _id: id, customer_id: "other-db", amount: 90 })
  })
  return { ...fixture, second, malformedId, missingFieldId }
}

export function spyOnFindOne() {
  return vi.spyOn(api.Collection.prototype, "findOne")
}
