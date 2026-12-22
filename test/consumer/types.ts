import { ObjectId, type Db } from "mongodb"
import {
  collection,
  mongoshape,
  number,
  objectId,
  string,
  type InferCollectionSelect,
} from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
})
declare const nativeDb: Db
const db = mongoshape(nativeDb, { schema: { shopOrders: orders } })
const schemaKeys: Equal<keyof typeof db, "shopOrders"> = true
void schemaKeys
// @ts-expect-error Only the bound schema key is present.
void db.orders
const row = await db.shopOrders.findOne({ id: new ObjectId() })
type Expected = { id: ObjectId; customerId: string; amount: number }
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
const exact: Equal<typeof row, Expected | null> = true
void exact
// @ts-expect-error The result may be null before narrowing.
void row.id
if (row === null) throw new Error("unreachable")
const requiredId: ObjectId = row.id
void requiredId
// @ts-expect-error The result uses the application id spelling.
void row._id
// @ts-expect-error Stored _id is not an application filter key for mapped id.
void db.shopOrders.findOne({ _id: new ObjectId() })
const nativeIdOrders = collection("native-ids", {
  _id: objectId(),
  customerId: string(),
  amount: number(),
})
const nativeIdDb = mongoshape(nativeDb, { schema: { nativeIdOrders } })
const nativeIdRow = await nativeIdDb.nativeIdOrders.findOne({ _id: new ObjectId() })
type NativeIdExpected = { _id: ObjectId; customerId: string; amount: number }
const nativeIdExact: Equal<typeof nativeIdRow, NativeIdExpected | null> = true
void nativeIdExact
type Selected = InferCollectionSelect<typeof orders>
const selected: Equal<Selected, Expected> = true
void selected
type IsAny<T> = 0 extends 1 & T ? true : false
const idIsNotAny: Equal<IsAny<typeof row.id>, false> = true
const selectedIsNotAny: Equal<IsAny<Selected>, false> = true
const customerIsNotAny: Equal<IsAny<typeof row.customerId>, false> = true
const amountIsNotAny: Equal<IsAny<typeof row.amount>, false> = true
void idIsNotAny
void selectedIsNotAny
void customerIsNotAny
void amountIsNotAny

// @ts-expect-error Unknown application field must be rejected at the key.
void db.shopOrders.findOne({ customer: "c1" })
// @ts-expect-error A mapped ObjectId must not accept a string.
void db.shopOrders.findOne({ id: "507f1f77bcf86cd799439011" })
// @ts-expect-error A string field must not accept a number.
void db.shopOrders.findOne({ customerId: 42 })

// Collection structure diagnostics are asserted at the field or schema entry.
// @ts-expect-error Missing root ID.
collection("missing", { customerId: string() })
// @ts-expect-error Wrong root ID kind.
collection("wrong", { id: string("_id") })
// @ts-expect-error Wrong root ID remains invalid when siblings exist.
collection("wrong-with-sibling", { id: string("_id"), amount: number() })
// @ts-expect-error Duplicate root ID names.
collection("duplicate-id", { id: objectId("_id"), legacyId: objectId("_id") })
// @ts-expect-error Mapped sibling stored-name collision.
collection("mapped-collision", {
  id: objectId("_id"),
  first: string("same"),
  second: number("same"),
})
// @ts-expect-error Unmapped key collides with mapped stored name.
collection("unmapped-collision", { id: objectId("_id"), first: string("second"), second: number() })
// @ts-expect-error Empty application field name.
collection("empty-field", { id: objectId("_id"), "": string() })
// @ts-expect-error Dotted application field name.
collection("dotted-field", { id: objectId("_id"), "a.b": string() })
// @ts-expect-error Leading dollar application field name.
collection("dollar-field", { id: objectId("_id"), $bad: string() })
// @ts-expect-error NUL application field name.
collection("nul-field", { id: objectId("_id"), ["bad\0name"]: string() })
// @ts-expect-error Empty stored field name.
collection("empty-stored", { id: objectId("_id"), bad: string("") })
// @ts-expect-error Dotted stored field name.
collection("dotted-stored", { id: objectId("_id"), bad: string("a.b") })
// @ts-expect-error Leading dollar stored field name.
collection("dollar-stored", { id: objectId("_id"), bad: string("$bad") })
// @ts-expect-error NUL stored field name.
collection("nul-stored", { id: objectId("_id"), bad: string("bad\0name") })
// @ts-expect-error Invalid stored names are rejected at the constructor.
string("bad.name")
mongoshape(nativeDb, {
  // @ts-expect-error Duplicate stored collection names.
  schema: { first: orders, second: collection("orders", { id: objectId("_id") }) },
})
// @ts-expect-error Non-definition schema value.
mongoshape(nativeDb, { schema: { bad: { name: "orders" } } })
