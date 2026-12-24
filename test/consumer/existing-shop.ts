import { ObjectId } from "mongodb"
import { collection, mongoshape, number, object, objectId, oneOf, string } from "mongoshape"
import type { Db } from "mongodb"

const address = object("shipping_address", { postalCode: string("postal_code") })
const optionalOrders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  status: oneOf(["open", "paid"]),
  amount: number(),
  shipping: address.nullable().optional().default(null),
})
const requiredOrders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  status: oneOf(["open", "paid"]),
  amount: number(),
  shipping: address.nullable(),
})
declare const nativeDb: Db
const optionalBound = mongoshape(nativeDb, { schema: { orders: optionalOrders } }).orders
const requiredBound = mongoshape(nativeDb, { schema: { orders: requiredOrders } }).orders
const id = new ObjectId()

async function checkShopTypes() {
  const maybeOrder = await optionalBound.findOne({ id })
  if (maybeOrder !== null) {
    const maybeShipping: { postalCode: string } | null | undefined = maybeOrder.shipping
    void maybeShipping
    // @ts-expect-error Optional shipping can be absent, but amount stays numeric.
    const malformedAmount: string = maybeOrder.amount
    void malformedAmount
  }
  const requiredOrder = await requiredBound.findOne({ id })
  if (requiredOrder !== null) {
    const requiredShipping: { postalCode: string } | null = requiredOrder.shipping
    void requiredShipping
  }
  const customers = await optionalBound.find({}, { projection: { id: 0, customerId: 1 } }).toArray()
  const exactCustomers: { customerId: string }[] = customers
  void exactCustomers
  const customersShapeExact: Equal<typeof customers, { customerId: string }[]> = true
  void customersShapeExact
  const firstCustomer = customers[0]
  if (firstCustomer) {
    const customer: string = firstCustomer.customerId
    void customer
    // @ts-expect-error The ID was explicitly excluded from the projection.
    const projectedId: ObjectId = firstCustomer.id
    void projectedId
    // @ts-expect-error Customer-only rows do not include the order amount.
    const projectedAmount: number = firstCustomer.amount
    void projectedAmount
  }

  const payment = await optionalBound.updateOne({ id }, { $set: { status: "paid" } })
  const matched: number = payment.matchedCount
  const modified: number = payment.modifiedCount
  void [matched, modified]
  // @ts-expect-error A legacy string amount cannot be written through the numeric definition.
  await optionalBound.updateOne({ id }, { $set: { amount: "45" } })

  const report = optionalBound
    .aggregate()
    .match({ customerId: "c1", status: "paid" })
    .group({ _id: "$customerId", total: { $sum: "$amount" }, count: { $count: {} } })
  const rows = await report.toArray()
  const reportRowsExact: Equal<typeof rows, { _id: string; total: number; count: number }[]> = true
  void reportRowsExact
  if (rows[0]) {
    const total: number = rows[0].total
    const count: number = rows[0].count
    void [total, count]
  }
  // @ts-expect-error Grouped reports do not retain collection fields.
  report.match({ amount: 45 })
}
void checkShopTypes

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
