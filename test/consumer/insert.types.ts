import {
  InferCollectionSelect,
  InferCollectionInput,
  collection,
  objectId,
  mongoshape,
  string,
  number,
  boolean,
  date,
  oneOf,
  decimal128,
  binary,
  uuid,
  object,
} from "mongoshape"
import { orders, type Equal, type Expected, nativeDb, db, readSession } from "./fixtures.types.js"
import { ObjectId, Decimal128, Binary, UUID, ClientSession } from "mongodb"

export type Selected = InferCollectionSelect<typeof orders>
const selected: Equal<Selected, Expected> = true
void selected
type NewOrder = InferCollectionInput<typeof orders>
const insertInputExact: Equal<NewOrder, { id?: ObjectId; customerId: string; amount: number }> =
  true
void insertInputExact
const withOrdinaryId = collection("x", { id: objectId("_id"), other: objectId() })
type WithOrdinaryId = InferCollectionInput<typeof withOrdinaryId>
// @ts-expect-error Ordinary ObjectId fields are required.
const ordinaryIdIsRequired: WithOrdinaryId = {}
void ordinaryIdIsRequired
const ordinaryIdBound = mongoshape(nativeDb, { schema: { item: withOrdinaryId } }).item
// @ts-expect-error The bound insert also requires an ordinary ObjectId field.
void ordinaryIdBound.insertOne({ id: new ObjectId() })
const underscoredRoot = collection("underscored-root", { _id: objectId(), value: string() })
type UnderscoredRootInput = InferCollectionInput<typeof underscoredRoot>
const underscoredRootExact: Equal<UnderscoredRootInput, { _id?: ObjectId; value: string }> = true
void underscoredRootExact
const stringRoot = collection("string-root", { id: string("_id"), value: string() })
const uuidRoot = collection("uuid-root", { id: uuid("_id"), value: string() })
type StringRootInput = InferCollectionInput<typeof stringRoot>
type UuidRootInput = InferCollectionInput<typeof uuidRoot>
const stringRootInputExact: Equal<StringRootInput, { id: string; value: string }> = true
const uuidRootInputExact: Equal<UuidRootInput, { id: UUID; value: string }> = true
void stringRootInputExact
void uuidRootInputExact
const stringRootDb = mongoshape(nativeDb, { schema: { stringRoot } }).stringRoot
const uuidRootDb = mongoshape(nativeDb, { schema: { uuidRoot } }).uuidRoot
const stringRootInsertResult: Equal<
  ReturnType<typeof stringRootDb.insertOne>,
  Promise<string>
> = true
const uuidRootInsertResult: Equal<ReturnType<typeof uuidRootDb.insertOne>, Promise<UUID>> = true
void stringRootInsertResult
void uuidRootInsertResult
void stringRootDb.insertOne({ id: "order-1", value: "first" })
void uuidRootDb.insertMany([{ id: new UUID(), value: "first" }])
const uuidBatchResult: Equal<ReturnType<typeof uuidRootDb.insertMany>, Promise<UUID[]>> = true
void uuidBatchResult
// @ts-expect-error UUID root filters reject strings.
void uuidRootDb.findOne({ id: "order-1" })
// @ts-expect-error A custom root ID cannot be changed by a partial update.
void stringRootDb.updateOne({ id: "order-1" }, { $set: { id: "order-2" } })
// @ts-expect-error A custom UUID root ID cannot be changed by a partial update.
void uuidRootDb.updateOne({ id: new UUID() }, { $set: { id: new UUID() } })
// @ts-expect-error Custom string IDs are required on insert.
void stringRootDb.insertOne({ value: "missing id" })
// @ts-expect-error Custom UUID IDs are required on insert.
void uuidRootDb.insertMany([{ value: "missing id" }])
const scalarOrders = collection("scalar-orders", {
  id: objectId("_id"),
  label: string("label_text"),
  amount: number(),
  enabled: boolean(),
  createdAt: date(),
  status: oneOf("status_text", ["open", "paid"]),
  price: decimal128(),
  payload: binary(),
  token: uuid(),
})
type ScalarInput = InferCollectionInput<typeof scalarOrders>
type ExpectedScalarInput = {
  id?: ObjectId
  label: string
  amount: number
  enabled: boolean
  createdAt: Date
  status: "open" | "paid"
  price: Decimal128
  payload: Binary
  token: UUID
}
const scalarInputExact: Equal<ScalarInput, ExpectedScalarInput> = true
void scalarInputExact
const scalarInput: ScalarInput = {
  label: "a",
  amount: 45,
  enabled: true,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  status: "open",
  price: Decimal128.fromString("1.2"),
  payload: new Binary(),
  token: new UUID(),
}
void scalarInput
// @ts-expect-error The scalar root ID alone may be omitted; other scalar fields stay required.
const incompleteScalarInput: ScalarInput = {
  label: "a",
  amount: 45,
  enabled: true,
  createdAt: new Date(),
  status: "open",
  price: Decimal128.fromString("1.2"),
  payload: new Binary(),
}
void incompleteScalarInput
type ScalarSelect = InferCollectionSelect<typeof scalarOrders>
type ExpectedScalarSelect = {
  id: ObjectId
  label: string
  amount: number
  enabled: boolean
  createdAt: Date
  status: "open" | "paid"
  price: Decimal128
  payload: Binary
  token: UUID
}
const scalarSelectExact: Equal<ScalarSelect, ExpectedScalarSelect> = true
void scalarSelectExact
const scalarDb = mongoshape(nativeDb, { schema: { scalar: scalarOrders } })
void scalarDb.scalar.insertOne({ ...scalarInput, status: "paid" })
// @ts-expect-error Invalid status is rejected beside the valid scalar input shape.
void scalarDb.scalar.insertOne({ ...scalarInput, status: "pending" })
export declare const session: ClientSession
const savedScalarOptions = { session }
void scalarDb.scalar.insertOne(scalarInput, savedScalarOptions)
const extraScalarOptions = { session, projection: {} }
// @ts-expect-error Saved insert options reject unsupported keys.
void scalarDb.scalar.insertOne(scalarInput, extraScalarOptions)
// @ts-expect-error An optional root ID still rejects explicit undefined.
void scalarDb.scalar.insertOne({ ...scalarInput, id: undefined })
const savedScalarInput = { ...scalarInput, unexpected: true }
// @ts-expect-error Saved insert inputs reject visible extra keys.
void scalarDb.scalar.insertOne(savedScalarInput)
const scalarInputAlternatives = (choose: boolean) =>
  choose
    ? { ...scalarInput, status: "open" as const }
    : { ...scalarInput, status: "paid" as const, extra: true }
// @ts-expect-error Every branch of a saved input union is checked.
void scalarDb.scalar.insertOne(scalarInputAlternatives(true))
// @ts-expect-error A stored name must be a valid MongoDB field name.
oneOf("bad.name", ["a"])
// @ts-expect-error Insert rejects unknown input until the caller narrows it.
void db.shopOrders.insertOne(unknownBody)
declare const unknownBody: unknown
// @ts-expect-error amount must be a number.
void db.shopOrders.insertOne({ customerId: "c1", amount: "45" })
// @ts-expect-error visible extra keys are rejected.
void db.shopOrders.insertOne({ customerId: "c1", amount: 45, typo: true })
void db.shopOrders.insertOne({ customerId: "c1", amount: 45 })
const insertIdPromise = db.shopOrders.insertOne({ customerId: "c1", amount: 45 })
const insertResultExact: Equal<typeof insertIdPromise, Promise<ObjectId>> = true
void insertResultExact
const insertManyIdPromise = db.shopOrders.insertMany([
  { customerId: "c1", amount: 45 },
  { id: new ObjectId(), customerId: "c2", amount: 30 },
])
const insertManyResultExact: Equal<typeof insertManyIdPromise, Promise<ObjectId[]>> = true
void insertManyResultExact
type InsertedIdElement = Awaited<typeof insertManyIdPromise>[number]
const insertedIdElementExact: Equal<InsertedIdElement, ObjectId> = true
void insertedIdElementExact
const savedBatch: { customerId: string; amount: number }[] = [
  { customerId: "saved-one", amount: 1 },
]
const savedBatchIds = db.shopOrders.insertMany(savedBatch)
const savedBatchResultExact: Equal<typeof savedBatchIds, Promise<ObjectId[]>> = true
void savedBatchResultExact
void db.shopOrders.insertMany([{ customerId: "c1", amount: 45 }], { session: readSession })
// @ts-expect-error insertMany does not expose the driver's ordered option.
void db.shopOrders.insertMany([{ customerId: "c1", amount: 45 }], { ordered: false })
// @ts-expect-error Ordered batches must not be empty.
void db.shopOrders.insertMany([])
// @ts-expect-error Insert batches reject visible extra keys.
void db.shopOrders.insertMany([{ customerId: "c1", amount: 45, typo: true }])
void db.shopOrders.insertMany([
  { customerId: "c1", amount: 45 },
  // @ts-expect-error Every batch item is checked against the insert input.
  { customerId: "c2", amount: "30" },
])
void db.shopOrders.insertMany([
  { customerId: "c1", amount: 45 },
  // @ts-expect-error Explicit undefined is not omission in any batch item.
  { customerId: "c2", amount: 30, id: undefined },
])
const batchAlternatives: (
  | { customerId: string; amount: number }
  | { customerId: string; amount: number; typo: true }
)[] = [
  { customerId: "c1", amount: 45 },
  { customerId: "c2", amount: 30, typo: true },
]
// @ts-expect-error Every alternative in a saved batch expression is checked.
void db.shopOrders.insertMany(batchAlternatives)
const nestedBatchDefinition = collection("nested-batches", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  billing: object("billing_address", { postalCode: string("postal_code") }),
})
const nestedBatchDb = mongoshape(nativeDb, { schema: { batch: nestedBatchDefinition } }).batch
// @ts-expect-error Inline nested inserts reject extra keys.
void nestedBatchDb.insertMany([
  { customerId: "nested-extra", billing: { postalCode: "A2", extra: true } },
])
const nestedBatchAlternatives: (
  | { customerId: string; billing: { postalCode: string } }
  | { customerId: string; billing: { postalCode: string; extra: true } }
)[] = [
  { customerId: "nested-valid", billing: { postalCode: "A1" } },
  { customerId: "nested-extra", billing: { postalCode: "A2", extra: true } },
]
// @ts-expect-error Every saved batch alternative rejects extra nested keys.
void nestedBatchDb.insertMany(nestedBatchAlternatives)
