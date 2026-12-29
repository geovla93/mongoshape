import type { ObjectId } from "mongodb"
import {
  array,
  collection,
  date,
  type InferCollectionSelect,
  type InferQueryRow,
  mongoshape,
  object,
  objectId,
  string,
} from "mongoshape"
import { type Equal, nativeDb } from "./fixtures.types.js"

const address = object({ postalCode: string("postal_code").optional() })
const orders = collection("orders", {
  id: objectId("_id"),
  createdAt: date("created_at"),
  shipping: address.nullable().optional(),
  addresses: array(address.nullable()),
  tags: array(string()),
})
const bound = mongoshape(nativeDb, { schema: { orders } }).orders
const query = bound.find({}, { includeUndeclared: true, sort: { createdAt: -1 }, limit: 5 })
type Row = InferQueryRow<typeof query>
const row = await bound.findOne({}, { includeUndeclared: true })
const sameRow: Equal<typeof row, Row | null> = true
const id: Equal<Row["id"], ObjectId> = true
const created: Equal<Row["createdAt"], Date> = true
const tags: Equal<Row["tags"], string[]> = true
const extra: Equal<Row["legacy_ref"], unknown> = true
type Address = { postalCode?: string } & Record<string, unknown>
const shipping: Equal<Row["shipping"], Address | null | undefined> = true
const addresses: Equal<Row["addresses"], (Address | null)[]> = true
void [sameRow, id, created, tags, extra, shipping, addresses]

if (row) {
  // @ts-expect-error An undeclared field requires narrowing.
  row.legacy_ref.toUpperCase()
  if (typeof row.legacy_ref === "string") row.legacy_ref.toUpperCase()
  // @ts-expect-error Reading a stored field does not declare it for updates.
  void bound.updateOne({ id: row.id }, { $set: { legacy_ref: "PO-9" } })
}
// @ts-expect-error Filters require declared fields even on an opted-in query.
void bound.find({ legacy_ref: "PO-9" }, { includeUndeclared: true })

type Declared = InferCollectionSelect<typeof orders>
declare const declared: Declared
// @ts-expect-error The collection definition still has only declared keys.
void declared.legacy_ref
declare const flag: boolean
const dynamic = bound.find({}, { includeUndeclared: flag })
const disabled = await bound.findOne({}, { includeUndeclared: false })
const dynamicExact: Equal<InferQueryRow<typeof dynamic>, Declared> = true
const disabledExact: Equal<typeof disabled, Declared | null> = true
void [dynamicExact, disabledExact]

const projected = bound.find({}, { projection: { id: 1 }, includeUndeclared: false })
const projectedExact: Equal<InferQueryRow<typeof projected>, { id: ObjectId }> = true
void projectedExact
// @ts-expect-error Only full reads can include undeclared fields.
void bound.find({}, { projection: { id: 1 }, includeUndeclared: true })
const incompatible = { projection: { tags: 0 }, includeUndeclared: true } as const
// @ts-expect-error Exclusion projections are also incompatible with the opt-in.
void bound.findOne({}, incompatible)
// @ts-expect-error Aggregations do not accept the full read option.
void bound.aggregate({ includeUndeclared: true })
