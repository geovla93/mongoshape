import { collection, mongoshape, number, object, objectId, string } from "mongoshape"
import type { Db } from "mongodb"

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type IsAny<T> = 0 extends 1 & T ? true : false
type RejectAny<T> = IsAny<T> extends true ? never : T

declare const nativeDb: Db
const orders = collection("release-type-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  shipping: object("shipping_address", { postalCode: string("postal_code") })
    .nullable()
    .optional(),
})
const bound = mongoshape(nativeDb, { schema: { orders } }).orders

const totals = bound.aggregate().group({ _id: "$customerId", total: { $sum: "$amount" } })
const rowsPromise = totals.toArray()
type TotalRow = Awaited<typeof rowsPromise>[number]
const totalRowExact: Equal<TotalRow, { _id: string; total: number }> = true
const totalPromiseNotAny: Equal<IsAny<typeof rowsPromise>, false> = true
const totalArrayNotAny: Equal<IsAny<Awaited<typeof rowsPromise>>, false> = true
const totalRowNotAny: Equal<IsAny<TotalRow>, false> = true
const totalKeyNotAny: Equal<IsAny<TotalRow["_id"]>, false> = true
const totalNotAny: Equal<IsAny<TotalRow["total"]>, false> = true
void [
  totalRowExact,
  totalPromiseNotAny,
  totalArrayNotAny,
  totalRowNotAny,
  totalKeyNotAny,
  totalNotAny,
]
declare const inferredTotalRow: TotalRow
// @ts-expect-error The released total is a number, not an open or unknown field.
void inferredTotalRow.missing

async function checkAsyncRows() {
  for await (const row of totals) {
    const exact: Equal<typeof row, { _id: string; total: number }> = true
    const notAny: Equal<IsAny<typeof row.total>, false> = true
    void [exact, notAny]
    // @ts-expect-error Async rows retain the exact grouped shape.
    void row.amount
  }
}
void checkAsyncRows

const postalRows = bound.find({}, { projection: { id: 0, "shipping.postalCode": 1 } }).toArray()
type PostalRow = Awaited<typeof postalRows>[number]
const postalExact: Equal<PostalRow, { shipping?: { postalCode: string } }> = true
const postalPromiseNotAny: Equal<IsAny<typeof postalRows>, false> = true
const postalArrayNotAny: Equal<IsAny<Awaited<typeof postalRows>>, false> = true
const postalRowNotAny: Equal<IsAny<PostalRow>, false> = true
const shippingObjectNotAny: Equal<IsAny<NonNullable<PostalRow["shipping"]>>, false> = true
const postalNotAny: Equal<IsAny<NonNullable<PostalRow["shipping"]>["postalCode"]>, false> = true
void [
  postalExact,
  postalPromiseNotAny,
  postalArrayNotAny,
  postalRowNotAny,
  shippingObjectNotAny,
  postalNotAny,
]
declare const inferredPostalRow: PostalRow
// @ts-expect-error The nested projection preserves only the selected mapped leaf.
void inferredPostalRow.amount

type ReplacedPostalCode = { shipping: { postalCode: any } }["shipping"]["postalCode"]
// @ts-expect-error A deep any regression must fail the public assertion.
const anyPostalSubstitutionRejected: RejectAny<ReplacedPostalCode> = 0
void anyPostalSubstitutionRejected

type ReplacedTotal = { _id: string; total: any }["total"]
// @ts-expect-error A total any regression must fail the public assertion.
const anyTotalSubstitutionRejected: RejectAny<ReplacedTotal> = 0
void anyTotalSubstitutionRejected
