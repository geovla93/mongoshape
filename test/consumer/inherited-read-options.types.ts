import { collection, mongoshape, number, objectId, type InferQueryRow } from "mongoshape"
import { type Equal, nativeDb } from "./fixtures.types.js"

const orders = collection(
  "orders",
  { id: objectId("_id"), amount: number() },
  { includeUndeclared: true },
)
const inheritedDb = mongoshape(nativeDb, { schema: { orders } })
const inherited = inheritedDb.orders.find({})
type InheritedRow = InferQueryRow<typeof inherited>
const inheritedExtra: Equal<InheritedRow["legacy_ref"], unknown> = true
void inheritedExtra

const explicitFalse = inheritedDb.orders.find({}, { includeUndeclared: false })
type ExplicitFalseRow = InferQueryRow<typeof explicitFalse>
const explicitFalseExact: Equal<
  ExplicitFalseRow,
  { id: import("mongodb").ObjectId; amount: number }
> = true
void explicitFalseExact

const runtimeFlag: boolean = Math.random() > 0.5
const runtimeOverride = inheritedDb.orders.find({}, { includeUndeclared: runtimeFlag })
type RuntimeOverrideRow = InferQueryRow<typeof runtimeOverride>
const runtimeOverrideExact: Equal<
  RuntimeOverrideRow,
  { id: import("mongodb").ObjectId; amount: number }
> = true
void runtimeOverrideExact

const defaultOrders = collection("default_orders", { id: objectId("_id"), amount: number() })
const databaseOn = mongoshape(nativeDb, {
  schema: { orders: defaultOrders },
  includeUndeclared: true,
})
const databaseInherited = databaseOn.orders.find({})
type DatabaseInheritedRow = InferQueryRow<typeof databaseInherited>
const databaseExtra: Equal<DatabaseInheritedRow["legacy_ref"], unknown> = true
void databaseExtra

const databaseOff = mongoshape(nativeDb, {
  schema: { orders: defaultOrders },
  includeUndeclared: false,
})
const collectionOverride = databaseOff.orders.find({}, { includeUndeclared: true })
type CollectionOverrideRow = InferQueryRow<typeof collectionOverride>
const collectionExtra: Equal<CollectionOverrideRow["legacy_ref"], unknown> = true
void collectionExtra

declare const databaseFlag: boolean
const runtimeDatabase = mongoshape(nativeDb, {
  schema: { orders: defaultOrders },
  includeUndeclared: databaseFlag,
})
const runtimeDatabaseRow = runtimeDatabase.orders.find({})
type RuntimeDatabaseRow = InferQueryRow<typeof runtimeDatabaseRow>
const runtimeDatabaseExact: Equal<
  RuntimeDatabaseRow,
  { id: import("mongodb").ObjectId; amount: number }
> = true
void runtimeDatabaseExact

const defaultDb = mongoshape(nativeDb, { schema: { orders: defaultOrders } })
const defaultRow = defaultDb.orders.find({})
type DefaultRow = InferQueryRow<typeof defaultRow>
const noExtra: Equal<DefaultRow, { id: import("mongodb").ObjectId; amount: number }> = true
void noExtra

const projection = inheritedDb.orders.find({}, { projection: { amount: 1 } })
type ProjectionRow = InferQueryRow<typeof projection>
const projectionExact: Equal<ProjectionRow, { id: import("mongodb").ObjectId; amount: number }> =
  true
void projectionExact
