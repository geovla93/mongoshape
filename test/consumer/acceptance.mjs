import assert from 'node:assert/strict'
import { MongoClient, ObjectId } from 'mongodb'
import {
  collection, mongoshape, number, objectId, string, MongoShapeValidationError,
} from 'mongoshape'

const uri = process.env.MONGODB_URI
assert.ok(uri, 'MONGODB_URI must identify a test replica set')
const client = new MongoClient(uri, { monitorCommands: true })
const dbNames = [0, 1].map(() => `mongoshape18_${process.pid}_${new ObjectId().toHexString()}`)
const commandStarted = []
client.on('commandStarted', event => commandStarted.push(event))

const definition = collection('orders', {
  id: objectId('_id'),
  customerId: string('customer_id'),
  amount: number(),
})
assert.throws(() => collection('bad', { id: definition }))
assert.throws(() => collection('bad', { id: objectId(null) }))
assert.throws(() => collection('bad', { id: objectId('_id'), label: string('value'), value: number() }), /Duplicate stored field name/)
assert.throws(() => mongoshape(client.db(dbNames[0]), { schema: { fake: { ...definition } } }))
await client.connect()
try {
  const hello = await client.db('admin').command({ hello: 1 })
  assert.ok(hello.setName, 'MONGODB_URI must connect to a replica set')
  const nativeDbs = dbNames.map(name => client.db(name))
  const calls = []
  let injectedDriverError = null
  for (const nativeDb of nativeDbs) {
    const nativeCollection = nativeDb.collection.bind(nativeDb)
    nativeDb.collection = (...args) => {
      const target = nativeCollection(...args)
      if (args[0] === 'orders') {
        const originalFindOne = target.findOne.bind(target)
        target.findOne = (...callArgs) => {
          calls.push({ db: nativeDb.databaseName, args: callArgs })
          if (injectedDriverError) throw injectedDriverError
          return originalFindOne(...callArgs)
        }
      }
      return target
    }
  }

  const commandsBeforeBinding = commandStarted.length
  const bound = nativeDbs.map(nativeDb => mongoshape(nativeDb, {
    schema: { shopOrders: definition },
  }))
  assert.deepEqual(Object.keys(bound[0]), ['shopOrders'])
  assert.equal(calls.length, 0, 'binding must not call findOne')
  assert.equal(commandStarted.length, commandsBeforeBinding, 'binding must perform no database commands')

  const id = new ObjectId()
  const badId = new ObjectId()
  await nativeDbs[0].collection('orders').insertOne({
    _id: id, customer_id: 'c1', amount: 65, unmodeled: 'keep me',
  })
  await nativeDbs[0].collection('orders').insertOne({
    _id: badId, customerId: 'c2', customer_id: 'c2', amount: '45',
  })
  await nativeDbs[1].collection('orders').insertOne({
    _id: id, customer_id: 'other-db', amount: 90,
  })

  const session = client.startSession()
  try {
    const startedBeforeLookup = commandStarted.length
    assert.deepEqual(
      await bound[0].shopOrders.findOne({ id }, { session }),
      { id, customerId: 'c1', amount: 65 },
    )
    const findCall = calls.at(-1)
    assert.deepEqual(findCall.args[0], { _id: id })
    assert.equal(findCall.args[1].session, session)
    const monitoredFind = commandStarted.slice(startedBeforeLookup).find(event =>
      event.commandName === 'find'
        && event.command.find === 'orders'
        && event.command.$db === dbNames[0]
        && event.command.filter?._id?.equals(id))
    assert.ok(monitoredFind, 'lookup must issue a find on the expected database and collection')
    assert.deepEqual(monitoredFind.command.lsid, session.id)

    assert.equal(await bound[0].shopOrders.findOne({ id: new ObjectId() }), null)
    const invalidBefore = calls.length
    await assert.rejects(bound[0].shopOrders.findOne({ id }, { projection: 7 }), error =>
      error instanceof MongoShapeValidationError && error.actual === 'number',
    )
    await assert.rejects(bound[0].shopOrders.findOne({ id }, { session: undefined }), error =>
      error instanceof MongoShapeValidationError && error.path === 'session' && error.actual === 'undefined',
    )
    await assert.rejects(bound[0].shopOrders.findOne({ id }, {}, 'extra'), error =>
      error instanceof MongoShapeValidationError && error.reason === 'unsupportedArguments',
    )
    await assert.rejects(bound[0].shopOrders.findOne({ constructor: true }), error =>
      error instanceof MongoShapeValidationError && error.path === 'constructor',
    )
    await assert.rejects(bound[0].shopOrders.findOne({ id: 'bad', amount: 'bad' }), error =>
      error instanceof MongoShapeValidationError && error.path === 'id',
    )
    assert.equal(calls.length, invalidBefore, 'invalid arguments stop before the driver')

    const protoDefinition = collection('proto_fields', {
      id: objectId('_id'),
      ['__proto__']: string('proto_value'),
    })
    const protoBound = mongoshape(nativeDbs[0], { schema: { special: protoDefinition } })
    await nativeDbs[0].collection('proto_fields').insertOne({ _id: badId, proto_value: 'safe' })
    const protoRow = await protoBound.special.findOne({ id: badId })
    assert.equal(Object.hasOwn(protoRow, '__proto__'), true)
    assert.equal(protoRow.__proto__, 'safe')
    assert.deepEqual(await bound[1].shopOrders.findOne({ id }), {
      id, customerId: 'other-db', amount: 90,
    })
    assert.equal(calls.at(-1).db, dbNames[1])
    assert.deepEqual(await nativeDbs[0].collection('orders').findOne({ _id: id }), {
      _id: id, customer_id: 'c1', amount: 65, unmodeled: 'keep me',
    }, 'unmodeled stored fields remain untouched')

    await assert.rejects(
      bound[0].shopOrders.findOne({ id: 'not-an-object-id' }),
      error => error instanceof MongoShapeValidationError
        && error.operation === 'findOne'
        && error.phase === 'input'
        && error.path === 'id'
        && error.reason === 'typeMismatch'
        && error.expected === 'objectId'
        && error.actual === 'string'
        && error.storedPath === '_id'
        && !error.message.includes('not-an-object-id'),
    )

    const beforeInvalid = calls.length
    const invalids = [
      () => bound[0].shopOrders.findOne({ id: 'not-an-object-id' }),
      () => bound[0].shopOrders.findOne({ _id: id }),
      () => bound[0].shopOrders.findOne({ id: null }),
      () => bound[0].shopOrders.findOne({ $where: 'this.amount > 0' }),
      () => bound[0].shopOrders.findOne({ id, typo: true }),
      () => bound[0].shopOrders.findOne({ id }, { projection: { amount: 1 } }),
      () => bound[0].shopOrders.findOne({ id }, { session: {} }),
      () => bound[0].shopOrders.findOne(),
    ]
    for (const invoke of invalids) {
      await assert.rejects(invoke(), error => error instanceof MongoShapeValidationError
        && error.phase === 'input')
    }
    assert.equal(calls.length, beforeInvalid, 'invalid inputs/options must not reach driver findOne')
    await assert.rejects(
      bound[0].shopOrders.findOne({ _id: id }),
      error => error instanceof MongoShapeValidationError
        && error.phase === 'input'
        && error.path === '_id'
        && error.reason === 'unknownField'
        && !('storedPath' in error),
    )

    assert.deepEqual(await bound[1].shopOrders.findOne({}), {
      id, customerId: 'other-db', amount: 90,
    }, 'empty filter is a valid read')

    await assert.rejects(
      bound[0].shopOrders.findOne({ customerId: 'c2' }),
      error => error instanceof MongoShapeValidationError
        && error.operation === 'findOne'
        && error.phase === 'result'
        && error.path === 'amount'
        && error.reason === 'typeMismatch'
        && error.expected === 'number'
        && error.actual === 'string'
        && !('storedPath' in error)
        && !JSON.stringify(error).includes('45'),
    )
    const badDoc = await nativeDbs[0].collection('orders').findOne({ _id: badId })
    assert.equal(badDoc.amount, '45', 'validation must not alter stored data')
    assert.equal(badDoc.customerId, 'c2', 'the application spelling must not satisfy a missing mapped field')

    const missingMapped = new ObjectId()
    await nativeDbs[0].collection('orders').insertOne({
      _id: missingMapped, customerId: 'stale-spelling', amount: 12,
    })
    await assert.rejects(
      bound[0].shopOrders.findOne({ id: missingMapped }),
      error => error instanceof MongoShapeValidationError
        && error.phase === 'result'
        && error.path === 'customerId'
        && error.reason === 'missingField'
        && error.expected === 'string'
        && error.actual === 'missing'
        && error.storedPath === 'customer_id',
    )

    const malformed = new ObjectId()
    await nativeDbs[0].collection('orders').insertOne({
      _id: malformed, customer_id: 'secret-payload', amount: 'private-value',
    })
    await assert.rejects(
      bound[0].shopOrders.findOne({ id: malformed }),
      error => error instanceof MongoShapeValidationError
        && error.phase === 'result'
        && error.path === 'amount'
        && !('storedPath' in error)
        && !error.message.includes('private-value')
        && !Object.values(error).includes('private-value'),
    )

    // Both public spellings for the required root ObjectId are valid.
    const nativeIdCollection = collection('nativeIds', {
      _id: objectId(), customerId: string('customer_id'), amount: number(),
    })
    const nativeIdBound = mongoshape(nativeDbs[0], { schema: { rows: nativeIdCollection } })
    await nativeDbs[0].collection('nativeIds').insertOne({ _id: id, customer_id: 'c1', amount: 65 })
    assert.deepEqual(await nativeIdBound.rows.findOne({ _id: id }), {
      _id: id, customerId: 'c1', amount: 65,
    })

    // Invalid collection shapes fail synchronously before any database operation.
    const structureCases = [
      () => collection('noRoot', { customerId: string('customer_id'), amount: number() }),
      () => collection('wrongRoot', { id: string('_id'), customerId: string('customer_id'), amount: number() }),
      () => collection('duplicateRoot', { id: objectId('_id'), _id: objectId(), customerId: string('customer_id'), amount: number() }),
      () => collection('duplicateStored', { id: objectId('_id'), first: string('same'), second: number('same') }),
      () => collection('', { id: objectId('_id') }),
      () => collection('$bad', { id: objectId('_id') }),
      () => collection('bad\u0000name', { id: objectId('_id') }),
      () => collection('bad.field', { id: objectId('_id') }),
      () => collection('badField', { '': string(), id: objectId('_id') }),
      () => collection('badField', { id: objectId('_id'), '$bad': string() }),
      () => collection('badName', { id: objectId(''), value: string() }),
      () => collection('badName', { id: objectId('_id'), 'bad\u0000name': string() }),
      () => collection('badName', { id: objectId('_id'), value: string('bad.name') }),
      () => collection('badName', { id: objectId('_id'), value: string('$bad') }),
      () => collection('badName', { id: objectId('_id'), value: string('bad\u0000name') }),
      () => collection('badName', { id: objectId('_id'), value: string('') }),
      () => collection('badName', { id: objectId('_id'), invalid: { child: string() } }),
    ]
    for (const make of structureCases) assert.throws(make)
    const beforeStructural = calls.length
    assert.throws(() => mongoshape(nativeDbs[0], { schema: { a: definition, b: definition } }))
    assert.throws(() => mongoshape(nativeDbs[0], { schema: { bad: {} } }))
    assert.equal(calls.length, beforeStructural, 'structural failures must precede driver operations')
  } finally {
    await session.endSession()
  }

  // Driver failures pass through as the exact original object.
  const driverError = new Error('injected driver failure')
  injectedDriverError = driverError
  await assert.rejects(bound[0].shopOrders.findOne({ id }), error => error === driverError)
  injectedDriverError = null
} finally {
  try {
    await Promise.all(dbNames.map(name => client.db(name).dropDatabase()))
  } finally {
    await client.close()
  }
}

console.log('issue 18 public runtime acceptance passed')
