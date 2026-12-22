import { ObjectId, type Db } from "mongodb"
import { collection, mongoshape, number, objectId, string, type InferCollectionSelect } from "mongoshape"

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number()
})
const db = mongoshape({} as Db, { schema: { shopOrders: orders } })
const row = await db.shopOrders.findOne({ id: new ObjectId() })
type Expected = { id: ObjectId; customerId: string; amount: number }
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
const exact: Equal<typeof row, Expected | null> = true
void exact
type Selected = InferCollectionSelect<typeof orders>
const selected: Equal<Selected, Expected> = true
void selected

// @ts-expect-error Unknown application field must be rejected at the key.
void db.shopOrders.findOne({ customer: "c1" })
// @ts-expect-error A mapped ObjectId must not accept a string.
void db.shopOrders.findOne({ id: "507f1f77bcf86cd799439011" })
// @ts-expect-error A string field must not accept a number.
void db.shopOrders.findOne({ customerId: 42 })
