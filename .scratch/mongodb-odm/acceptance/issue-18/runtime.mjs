import assert from 'node:assert/strict'
import { MongoClient, ObjectId } from 'mongodb'
import { collection, mongoshape, number, objectId, string, MongoShapeValidationError } from 'mongoshape'
const uri = process.env.MONGODB_URI
assert.ok(uri, 'MONGODB_URI must identify an isolated replica set')
const client = new MongoClient(uri)
await client.connect()
try {
  const nativeDb = client.db(`issue18_${process.pid}`)
  const orders = collection('orders', { id: objectId('_id'), customerId: string('customer_id'), amount: number() })
  const db = mongoshape(nativeDb, { schema: { shopOrders: orders } })
  const id = new ObjectId()
  await nativeDb.collection('orders').insertOne({ _id: id, customer_id: 'c1', amount: 65, extra: true })
  const session = client.startSession()
  const match = await db.shopOrders.findOne({ id }, { session })
  assert.deepEqual(match, { id, customerId: 'c1', amount: 65 })
  assert.equal(await db.shopOrders.findOne({ id: new ObjectId() }), null)
  await nativeDb.collection('orders').insertOne({ _id: new ObjectId(), customerId: 'not-mapped', customer_id: 'c2', amount: '45' })
  await assert.rejects(db.shopOrders.findOne({ customerId: 'c2' }), e => e instanceof MongoShapeValidationError && e.path === 'amount' && e.actual === 'string')
  await assert.rejects(db.shopOrders.findOne({ id: 'bad' }), e => e instanceof MongoShapeValidationError && e.phase === 'input')
  await assert.rejects(db.shopOrders.findOne({ id }, { projection: { amount: 1 } }), MongoShapeValidationError)
  await session.endSession()
  await nativeDb.dropDatabase()
} finally { await client.close() }
console.log('issue 18 public runtime checks passed')
