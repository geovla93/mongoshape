import { MongoClient } from "mongodb"

const [expected] = process.argv.slice(2)
const uri = process.env.MONGODB_URI
if (!uri || !expected) throw new Error("Set MONGODB_URI and expected MongoDB version")
const client = new MongoClient(uri)
await client.connect()
try {
  const { version } = await client.db("admin").command({ buildInfo: 1 })
  if (version !== expected) throw new Error(`expected MongoDB Server ${expected}, got ${version}`)
  const hello = await client.db("admin").command({ hello: 1 })
  if (typeof hello.setName !== "string" || !hello.setName || !hello.isWritablePrimary)
    throw new Error("expected a writable MongoDB replica set")
  console.log(
    JSON.stringify({ version, setName: hello.setName, writablePrimary: hello.isWritablePrimary }),
  )
} finally {
  await client.close()
}
