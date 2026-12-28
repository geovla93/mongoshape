import {
  type Equal,
  db,
  type Expected,
  readSession,
  nativeDb,
  type IsAny,
} from "./fixtures.types.js"
import { ObjectId } from "mongodb"
import { collection, objectId, object, string, array, mongoshape, number } from "mongoshape"
import { type Selected } from "./insert.types.js"

const schemaKeys: Equal<keyof typeof db, "shopOrders"> = true
void schemaKeys
// @ts-expect-error Only the bound schema key is present.
void db.orders
const row = await db.shopOrders.findOne({ id: new ObjectId() })
const exact: Equal<typeof row, Expected | null> = true
void exact
const fullFindWithEmptyOptions = db.shopOrders.find({}, {}).toArray()
const fullFindEmptyOptionsExact: Equal<Awaited<typeof fullFindWithEmptyOptions>, Expected[]> = true
void fullFindEmptyOptionsExact
const fullFindOneWithEmptyOptions = await db.shopOrders.findOne({}, {})
const fullFindOneEmptyOptionsExact: Equal<typeof fullFindOneWithEmptyOptions, Expected | null> =
  true
void fullFindOneEmptyOptionsExact
const matchingCount = await db.shopOrders.countDocuments(
  { customerId: "c1" },
  { session: readSession },
)
const matchingCountExact: Equal<typeof matchingCount, number> = true
void matchingCountExact
const uniqueCustomers = await db.shopOrders.distinct(
  "customerId",
  { amount: { $gte: 45 } },
  { session: readSession },
)
const uniqueCustomersExact: Equal<typeof uniqueCustomers, string[]> = true
void uniqueCustomersExact
const distinctAddress = collection("distinct-address", {
  id: objectId("_id"),
  shipping: object({
    postalCode: string("postal_code"),
    nullablePostalCode: string("postal_code_nullable").nullable().optional(),
  })
    .nullable()
    .optional(),
  orderCode: string(),
  addresses: array(object({ postalCode: string("postal_code") })),
  tags: array(string()),
})
const distinctAddressBound = mongoshape(nativeDb, { schema: { distinctAddress } }).distinctAddress
const uniquePostalCodes = await distinctAddressBound.distinct("shipping.postalCode", {})
const uniquePostalCodesExact: Equal<typeof uniquePostalCodes, string[]> = true
void uniquePostalCodesExact
const nullablePostalCodes = await distinctAddressBound.distinct("shipping.nullablePostalCode", {})
const nullablePostalCodesExact: Equal<typeof nullablePostalCodes, (string | null)[]> = true
void nullablePostalCodesExact
const mixedDistinctPath = Math.random() > 0.5 ? "orderCode" : "shipping.nullablePostalCode"
const mixedDistinctValues = await distinctAddressBound.distinct(mixedDistinctPath, {})
const mixedDistinctExact: Equal<typeof mixedDistinctValues, string[] | (string | null)[]> = true
void mixedDistinctExact
const postalOrCountPath = Math.random() > 0.5 ? "shipping.nullablePostalCode" : "tags"
// @ts-expect-error Arrays are rejected even when another union member is a scalar path.
void distinctAddressBound.distinct(postalOrCountPath, {})
// @ts-expect-error Distinct only accepts scalar application paths.
void distinctAddressBound.distinct("shipping", {})
// @ts-expect-error Distinct cannot target an array.
void distinctAddressBound.distinct("tags", {})
// @ts-expect-error Paths cannot cross arrays.
void distinctAddressBound.distinct("addresses.postalCode", {})
// @ts-expect-error Count options do not accept paging.
void db.shopOrders.countDocuments({}, { skip: 1 })
// @ts-expect-error Every count filter alternative must retain key validation.
void db.shopOrders.countDocuments({ typo: true })
// @ts-expect-error Count filters validate scalar values.
void db.shopOrders.countDocuments({ customerId: 42 })
// @ts-expect-error Count filters validate nested scalar values.
void distinctAddressBound.countDocuments({ "shipping.postalCode": 42 })
// @ts-expect-error Count requires a filter object.
void db.shopOrders.countDocuments(42)
declare const invalidCountFilter: { customerId: string } | { typo: true }
// @ts-expect-error Every saved count filter alternative must retain key validation.
void db.shopOrders.countDocuments(invalidCountFilter)
declare const validCountFilter: { customerId: string } | { amount: number }
void db.shopOrders.countDocuments(validCountFilter)
declare const invalidDistinctFilter: { customerId: string } | { typo: true }
// @ts-expect-error Every saved distinct filter alternative must retain key validation.
void db.shopOrders.distinct("customerId", invalidDistinctFilter)
// @ts-expect-error Distinct filters validate scalar values.
void db.shopOrders.distinct("customerId", { customerId: 42 })
// @ts-expect-error Distinct requires a filter object.
void db.shopOrders.distinct("customerId", 42)
declare const validDistinctFilter: { customerId: string } | { amount: number }
void db.shopOrders.distinct("customerId", validDistinctFilter)
// @ts-expect-error Distinct options do not accept projection.
void db.shopOrders.distinct("customerId", {}, { projection: { customerId: 1 } })
// @ts-expect-error Distinct options do not accept paging.
void db.shopOrders.distinct("customerId", {}, { limit: 1 })
// @ts-expect-error Distinct filters reject unknown fields.
void db.shopOrders.distinct("customerId", { typo: true })
// @ts-expect-error Distinct paths use application names.
void db.shopOrders.distinct("customer_id", {})
const projectedSortedRows = db.shopOrders
  .find({}, { projection: { id: 0, customerId: 1 }, sort: { amount: -1, id: 1 } })
  .toArray()
const projectedSortedRowsExact: Equal<
  Awaited<typeof projectedSortedRows>,
  { customerId: string }[]
> = true
void projectedSortedRowsExact
for await (const sortedRow of db.shopOrders.find(
  {},
  { projection: { id: 0, customerId: 1 }, sort: { amount: -1, id: 1 } },
)) {
  const sortedRowExact: Equal<typeof sortedRow, { customerId: string }> = true
  void sortedRowExact
  // @ts-expect-error Sort keys remain absent from sorted projected rows.
  void sortedRow.amount
}
const sortedFirst = await db.shopOrders.findOne(
  {},
  { projection: { id: 0, amount: 1 }, sort: { id: 1 } },
)
const sortedFirstExact: Equal<typeof sortedFirst, { amount: number } | null> = true
void sortedFirstExact
const pagedCustomerRows = db.shopOrders
  .find({}, { projection: { id: 0, customerId: 1 }, sort: { amount: -1 }, skip: 2, limit: 5 })
  .toArray()
const pagedCustomerRowsExact: Equal<
  Awaited<typeof pagedCustomerRows>,
  { customerId: string }[]
> = true
void pagedCustomerRowsExact
const sortableAddress = collection("sortable-address", {
  id: objectId("_id"),
  amount: number(),
  shipping: object({ postalCode: string("postal_code") }),
  tags: array(string()),
})
const sortableAddressBound = mongoshape(nativeDb, { schema: { sortableAddress } }).sortableAddress
void sortableAddressBound.find({}, { sort: { "shipping.postalCode": -1 } })
// @ts-expect-error Sort fields do not become part of a projected row.
void (await projectedSortedRows)[0]?.amount
// @ts-expect-error Embedded documents cannot be sorted as scalar fields.
void sortableAddressBound.find({}, { sort: { shipping: 1 } })
// @ts-expect-error Array fields cannot be sorted as scalar fields.
void sortableAddressBound.find({}, { sort: { tags: 1 } })
// @ts-expect-error Sort directions are literal 1 or -1.
void db.shopOrders.find({}, { sort: { amount: 0 } })
// @ts-expect-error Sorting requires at least one path.
void db.shopOrders.find({}, { sort: {} })
// @ts-expect-error Sort directions are literal 1 or -1.
void db.shopOrders.findOne({}, { sort: { amount: 0 } })
declare const savedSortAlternatives: { amount: 1 } | { amount: -1; typo: 1 }
// @ts-expect-error Every saved sort alternative must have only declared keys.
void db.shopOrders.find({}, { sort: savedSortAlternatives })
declare const returnedSortAlternatives: () => { amount: 1 } | { amount: 1; typo: -1 }
// @ts-expect-error Every returned sort alternative must have only declared keys.
void db.shopOrders.findOne({}, { sort: returnedSortAlternatives() })
declare const savedOptionAlternatives: { sort: { amount: 1 } } | { sort: { amount: -1; typo: 1 } }
// @ts-expect-error Every options alternative must retain sort key validation.
void db.shopOrders.find({}, savedOptionAlternatives)
declare const savedDirectionAlternatives: { amount: 1 } | { amount: 0 }
// @ts-expect-error Every sort alternative must use a supported direction.
void db.shopOrders.find({}, { sort: savedDirectionAlternatives })
const validSortAlternatives: { amount: 1; id: -1 } | { amount: -1; id: 1 } =
  Math.random() > 0.5 ? { amount: 1, id: -1 } : { amount: -1, id: 1 }
void db.shopOrders.findOne({}, { sort: validSortAlternatives })
const returnedDisjointSort = (field: "amount" | "id") =>
  field === "amount" ? { amount: 1 as const } : { id: -1 as const }
void db.shopOrders.find({}, { sort: returnedDisjointSort(Math.random() ? "amount" : "id") })
// @ts-expect-error Negative literal skip is rejected statically.
void db.shopOrders.find({}, { skip: -1 })
// @ts-expect-error Fractional literal skip is rejected statically.
void db.shopOrders.find({}, { skip: 1.5 })
// @ts-expect-error Scientific notation can represent a fractional page size.
void db.shopOrders.find({}, { skip: 1e-7 })
// @ts-expect-error Zero limit is rejected statically.
void db.shopOrders.find({}, { limit: 0 })
// @ts-expect-error Fractional literal limit is rejected statically.
void db.shopOrders.find({}, { limit: 1.5 })
void db.shopOrders.find({}, { skip: 0 })
declare const dynamicSkip: number
void db.shopOrders.find({}, { skip: dynamicSkip })
const optionalPageOptions: { skip?: number; limit?: number } = {}
void db.shopOrders.find({}, optionalPageOptions)
const optionalSortOption: { sort?: { amount: 1 } } = {}
void db.shopOrders.find({}, optionalSortOption)
// @ts-expect-error findOne does not support paging options.
void db.shopOrders.findOne({}, { skip: 0 })
declare const savedPageAlternatives: { limit: 1 } | { limit: 0 }
// @ts-expect-error Every page option alternative must have a positive limit.
void db.shopOrders.find({}, savedPageAlternatives)
declare const optionalSort: { sort: { amount?: 1 } }
// @ts-expect-error A sort with no required path may be empty.
void db.shopOrders.find({}, optionalSort)
const fullFindWithSession = db.shopOrders.find({}, { session: readSession }).toArray()
const fullFindSessionExact: Equal<Awaited<typeof fullFindWithSession>, Expected[]> = true
void fullFindSessionExact
const fullFindOneWithSession = await db.shopOrders.findOne({}, { session: readSession })
const fullFindOneSessionExact: Equal<typeof fullFindOneWithSession, Expected | null> = true
void fullFindOneSessionExact
void db.shopOrders.insertOne({ customerId: "c1", amount: 1 }, {})
void db.shopOrders.insertOne({ customerId: "c1", amount: 1 }, { session: readSession })
// @ts-expect-error Insert input still requires the declared non-default fields.
void db.shopOrders.insertOne({}, {})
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
type RejectAny<T> = IsAny<T> extends true ? never : T
type DeliberatelySubstitutedTotal = { _id: string; total: any }["total"]
// @ts-expect-error Replacing the report total with any must fail this check.
const anyTotalSubstitutionRejected: RejectAny<DeliberatelySubstitutedTotal> = 0
void anyTotalSubstitutionRejected
const idIsNotAny: Equal<IsAny<typeof row.id>, false> = true
const selectedIsNotAny: Equal<IsAny<Selected>, false> = true
const customerIsNotAny: Equal<IsAny<typeof row.customerId>, false> = true
const amountIsNotAny: Equal<IsAny<typeof row.amount>, false> = true
void idIsNotAny
void selectedIsNotAny
void customerIsNotAny

void amountIsNotAny
