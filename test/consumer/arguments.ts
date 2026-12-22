import { MongoClient, ObjectId } from "mongodb"
import { collection, mongoshape, objectId, string, number } from "mongoshape"

const client = new MongoClient("mongodb://127.0.0.1:27017")
const orders = collection("orders", { id: objectId("_id"), customerId: string(), amount: number() })
const bound = mongoshape(client.db(), { schema: { orders } }).orders
const id = new ObjectId()
void bound.findOne({ id, amount: 1 }, { session: client.startSession() })
void bound.findOne({})
// @ts-expect-error unknown filter key
void bound.findOne({ typo: true })
// @ts-expect-error wrong field value
void bound.findOne({ amount: "one" })
// @ts-expect-error unsupported option
void bound.findOne({ id }, { projection: { amount: 1 } })
const savedFilter = { id, typo: true }
// @ts-expect-error saved filter with an extra key
void bound.findOne(savedFilter)
const savedOptions = { session: client.startSession(), projection: { amount: 1 } }
// @ts-expect-error saved options with an extra key
void bound.findOne({ id }, savedOptions)
const validSavedFilter = { id, amount: 1 }
const validSavedOptions = { session: client.startSession() }
void bound.findOne(validSavedFilter, validSavedOptions)
declare const branchFilter: { id: typeof id } | { id: typeof id; typo: true }
// @ts-expect-error Extra key on one saved filter union member must be rejected.
void bound.findOne(branchFilter)
declare const branchOptions:
  | { session: ReturnType<typeof client.startSession> }
  | { session: ReturnType<typeof client.startSession>; projection: object }
// @ts-expect-error Extra key on one saved options union member must be rejected.
void bound.findOne({ id }, branchOptions)
// @ts-expect-error Explicit undefined is not omission when exact optional properties are enabled.
void bound.findOne({ id }, { session: undefined })
// @ts-expect-error A session must be a driver ClientSession.
void bound.findOne({ id }, { session: {} })
// @ts-expect-error collection instances are not fields
collection("bad", { id: orders })
// @ts-expect-error spreading a collection does not create a collection definition
mongoshape(client.db(), { schema: { fake: { ...orders } } })
// @ts-expect-error explicit duplicate stored names include an unmapped sibling
collection("bad", { id: objectId("_id"), label: string("value"), value: number() })
