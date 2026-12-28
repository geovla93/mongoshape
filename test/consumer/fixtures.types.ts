import { collection, objectId, string, number, oneOf, mongoshape, object } from "mongoshape"
import { Db, ClientSession, ObjectId } from "mongodb"

export const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
})
const paymentOrders = collection("payment-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  status: oneOf(["open", "paid"]),
})
export declare const nativeDb: Db
export const db = mongoshape(nativeDb, { schema: { shopOrders: orders } })
export const paymentOrdersBound = mongoshape(nativeDb, { schema: { paymentOrders } }).paymentOrders
const reportDefinition = collection("paid-order-reports", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]),
})
export const reportOrdersBound = mongoshape(nativeDb, {
  schema: { reportOrders: reportDefinition },
}).reportOrders
const facetJoinCustomerDefinition = collection("facet-join-customers", {
  id: objectId("_id"),
  code: string("customer_code"),
  displayName: string("display_name"),
  profile: object("profile_doc", { label: string("full_label") }).optional(),
})
export const facetJoinBound = mongoshape(nativeDb, {
  schema: { reportOrders: reportDefinition, shopCustomers: facetJoinCustomerDefinition },
})
export declare const readSession: ClientSession
export type Expected = { id: ObjectId; customerId: string; amount: number }
export type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
export type IsAny<T> = 0 extends 1 & T ? true : false
