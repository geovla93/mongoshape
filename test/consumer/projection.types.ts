import { db, type Equal, type Expected, nativeDb } from "./fixtures.types.js"
import { ObjectId } from "mongodb"
import { collection, objectId, string, number, object, array, mongoshape } from "mongoshape"

const customerProjection = { id: 0, customerId: 1 } as const
const projectedCustomers = db.shopOrders.find({}, { projection: customerProjection }).toArray()
type ProjectedCustomerRows = Awaited<typeof projectedCustomers>
const projectedCustomerExact: Equal<ProjectedCustomerRows, { customerId: string }[]> = true
void projectedCustomerExact
const idOnlyProjection = await db.shopOrders.findOne({}, { projection: { id: 1 } })
const idOnlyExact: Equal<typeof idOnlyProjection, { id: ObjectId } | null> = true
void idOnlyExact
// @ts-expect-error An ID-only inclusion does not expose customer fields.
void idOnlyProjection?.customerId
// @ts-expect-error The excluded ID is not in the projected document.
void (await projectedCustomers)[0]!.id
// @ts-expect-error Amount is not in the customer projection.
void (await projectedCustomers)[0]!.amount
const amountProjection = { id: 0, amount: 1 } as const
const projectedAmount = await db.shopOrders.findOne({}, { projection: amountProjection })
const projectedAmountExact: Equal<typeof projectedAmount, { amount: number } | null> = true
void projectedAmountExact
const omitAmountProjection = { amount: 0 } as const
const withoutAmount = await db.shopOrders.findOne({}, { projection: omitAmountProjection })
const withoutAmountExact: Equal<typeof withoutAmount, { id: ObjectId; customerId: string } | null> =
  true
void withoutAmountExact
// @ts-expect-error An empty projection is not a full read.
void db.shopOrders.find({}, { projection: {} })
const customerOrAmount = (field: "customerId" | "amount") =>
  field === "customerId" ? ({ id: 0, customerId: 1 } as const) : ({ id: 0, amount: 1 } as const)
const choice = customerOrAmount("amount")
const choiceRows = db.shopOrders.find({}, { projection: choice }).toArray()
type ChoiceRow = Awaited<typeof choiceRows>[number]
const choiceUnionExact: Equal<ChoiceRow, { customerId: string } | { amount: number }> = true
void choiceUnionExact
const selectOne = (field: "customerId" | "amount") =>
  field === "customerId"
    ? ({ id: 0, customerId: 1 } satisfies Partial<Record<keyof Expected, 0 | 1>>)
    : ({ id: 0, amount: 1 } satisfies Partial<Record<keyof Expected, 0 | 1>>)
const nullableChoice = await db.shopOrders.findOne({}, { projection: selectOne("customerId") })
const nullableChoiceExact: Equal<
  typeof nullableChoice,
  { customerId: string } | { amount: number } | null
> = true
void nullableChoiceExact
if (nullableChoice !== null) {
  if ("amount" in nullableChoice) nullableChoice.amount.toFixed(2)
  else nullableChoice.customerId.toUpperCase()
}
for await (const choiceRow of db.shopOrders.find({}, { projection: choice })) {
  const rowHasSupportedShape: Equal<typeof choiceRow, { customerId: string } | { amount: number }> =
    true
  void rowHasSupportedShape
}
for (const choiceRow of await choiceRows) {
  // @ts-expect-error A function exposes both choices, even with one literal call.
  choiceRow.amount.toFixed(2)
  if ("amount" in choiceRow) choiceRow.amount.toFixed(2)
  else choiceRow.customerId.toUpperCase()
}
const broadProjection: Partial<Record<keyof Expected, 0 | 1>> = { customerId: 1 }
// @ts-expect-error Broad projection annotations erase the selected keys.
void db.shopOrders.find({}, { projection: broadProjection })
const optionalProjection: { projection?: { customerId: 1 } } = {}
// @ts-expect-error An optional projected shape cannot safely infer a full or projected row.
void db.shopOrders.find({}, optionalProjection)
const fullOrProjected = (includeCustomer: boolean) =>
  includeCustomer ? ({ projection: { id: 0, customerId: 1 } } as const) : {}
const fullOrProjectedRows = db.shopOrders.find({}, fullOrProjected(true)).toArray()
type FullOrProjectedRow = Awaited<typeof fullOrProjectedRows>[number]
const fullOrProjectedExact: Equal<FullOrProjectedRow, Expected | { customerId: string }> = true
void fullOrProjectedExact
// @ts-expect-error Access requires narrowing across the full and projected alternatives.
void (await fullOrProjectedRows)[0]!.amount
const mixedReadChoices = (includeCustomer: boolean): { projection?: { customerId: 1 } } =>
  includeCustomer ? { projection: { customerId: 1 } } : {}
declare const dynamicReadChoice: boolean
// @ts-expect-error An inferred optional projection loses a complete alternatives boundary.
void db.shopOrders.find({}, mixedReadChoices(dynamicReadChoice))
const widenedProjection = { customerId: 1 as number }
// @ts-expect-error Projection flags must stay literal 0 or 1.
void db.shopOrders.find({}, { projection: widenedProjection })
declare const optionalProjectionFlag: { id: 0; customerId?: 1 }
// @ts-expect-error A possibly absent projection flag cannot infer a safe selected shape.
void db.shopOrders.find({}, { projection: optionalProjectionFlag })
declare const widenedIdProjection: { id: 0 | 1; customerId: 1 }
// @ts-expect-error A widened ID flag cannot imply that the ID is present.
void db.shopOrders.find({}, { projection: widenedIdProjection })
// @ts-expect-error Extra projection keys are rejected.
void db.shopOrders.find({}, { projection: { customerId: 1, typo: 1 } })
// @ts-expect-error Mixed inclusion and exclusion modes are rejected.
void db.shopOrders.find({}, { projection: { customerId: 1, amount: 0 } })
const computedProjection = (field: "customerId" | "amount") => ({
  id: 0 as const,
  [field]: 1 as const,
})
// @ts-expect-error Computed projection keys do not preserve a safe result shape.
void db.shopOrders.find({}, { projection: computedProjection("customerId") })
declare const savedChoice: { customerId: 1 } | { customerId: 1; typo: 1 }
// @ts-expect-error Extra keys in a structurally overlapping saved branch are rejected.
void db.shopOrders.find({}, { projection: savedChoice })
const returnSavedChoice = (): typeof savedChoice => savedChoice
// @ts-expect-error Extra keys in a structurally overlapping returned branch are rejected.
void db.shopOrders.find({}, { projection: returnSavedChoice() })
const branchProjection = (includeExtra: boolean) =>
  includeExtra ? ({ id: 0, amount: 1 } as const) : ({ id: 0, customerId: 1, typo: 1 } as const)
// @ts-expect-error Every saved projection branch is checked for undeclared keys.
void db.shopOrders.find({}, { projection: branchProjection(true) })
const projectionOrders = collection("projection-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  shipping: object("shipping_address", { postalCode: string("postal_code") })
    .nullable()
    .optional(),
  tags: array(string()),
})
export const projectionDb = mongoshape(nativeDb, { schema: { projectionOrders } }).projectionOrders
void projectionDb.aggregate().sort({ "shipping.postalCode": -1 })
// @ts-expect-error Sort accepts scalar paths and rejects whole documents.
void projectionDb.aggregate().sort({ shipping: 1 })
const wholeAddress = projectionDb.find({}, { projection: { id: 0, shipping: 1 } }).toArray()
type WholeAddressRow = Awaited<typeof wholeAddress>[number]
const wholeAddressExact: Equal<WholeAddressRow, { shipping?: { postalCode: string } | null }> = true
void wholeAddressExact
const postalOnly = await projectionDb.findOne(
  {},
  { projection: { id: 0, "shipping.postalCode": 1 } },
)
const postalOnlyExact: Equal<typeof postalOnly, { shipping?: { postalCode: string } } | null> = true
void postalOnlyExact
const wholeTags = await projectionDb.find({}, { projection: { id: 0, tags: 1 } }).toArray()
const wholeTagsExact: Equal<typeof wholeTags, { tags: string[] }[]> = true
void wholeTagsExact
const nestedExcluded = await projectionDb
  .find({}, { projection: { "shipping.postalCode": 0 } })
  .toArray()
const nestedExcludedExact: Equal<
  (typeof nestedExcluded)[number],
  { id: ObjectId; customerId: string; amount: number; shipping?: {} | null; tags: string[] }
> = true
void nestedExcludedExact
// @ts-expect-error A nested exclusion removes the selected leaf from the row type.
void nestedExcluded[0]!.shipping?.postalCode
const deepProjectionOrders = collection("deep-projection-orders", {
  key: objectId("_id"),
  postalCode: string().optional(),
  details: object("details", {
    postalCode: string("postal_code").optional(),
    region: object("region", {
      _id: objectId(),
      code: string("region_code"),
      label: string("region_label"),
    })
      .nullable()
      .optional(),
    note: string().optional(),
  })
    .nullable()
    .optional(),
})
const deepProjectionDb = mongoshape(nativeDb, {
  schema: { deepProjectionOrders },
}).deepProjectionOrders
const deepIncludedRows = await deepProjectionDb
  .find({}, { projection: { key: 0, "details.region.code": 1 } })
  .toArray()
const deepIncludedExact: Equal<
  (typeof deepIncludedRows)[number],
  { details?: { region?: { code: string } } }
> = true
void deepIncludedExact
// @ts-expect-error Embedded IDs are not implicitly retained in nested inclusion projections.
void deepIncludedRows[0]!.details?.region?._id
const siblingAndNestedRows = await deepProjectionDb
  .find({}, { projection: { postalCode: 1, "details.region.code": 1 } })
  .toArray()
const siblingAndNestedExact: Equal<
  (typeof siblingAndNestedRows)[number],
  { key: ObjectId; postalCode?: string; details?: { region?: { code: string } } }
> = true
void siblingAndNestedExact
const similarlyNamedPaths = await deepProjectionDb
  .find({}, { projection: { postalCode: 1, "details.postalCode": 1 } })
  .toArray()
const similarlyNamedPathsExact: Equal<
  (typeof similarlyNamedPaths)[number],
  { key: ObjectId; postalCode?: string; details?: { postalCode?: string } }
> = true
void similarlyNamedPathsExact
const deepExcludedRows = await deepProjectionDb
  .find({}, { projection: { "details.region.code": 0 } })
  .toArray()
const deepExcludedExact: Equal<
  (typeof deepExcludedRows)[number],
  {
    key: ObjectId
    postalCode?: string
    details?: {
      postalCode?: string
      region?: { _id: ObjectId; label: string } | null
      note?: string
    } | null
  }
> = true
void deepExcludedExact
const requiredProjectionOrders = collection("projection-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  shipping: object("shipping_address", { postalCode: string("postal_code") }).nullable(),
  tags: array(string()),
})
const requiredProjectionDb = mongoshape(nativeDb, {
  schema: { requiredProjectionOrders },
}).requiredProjectionOrders
const requiredPostalOnly = await requiredProjectionDb.findOne(
  {},
  { projection: { id: 0, "shipping.postalCode": 1 } },
)
const requiredPostalOnlyExact: Equal<
  typeof requiredPostalOnly,
  { shipping?: { postalCode: string } } | null
> = true
void requiredPostalOnlyExact
const aliasIdOrders = collection("alias-id-orders", {
  key: objectId("_id"),
  label: string("label_text"),
})
const aliasIdDb = mongoshape(nativeDb, { schema: { aliasIdOrders } }).aliasIdOrders
const aliasIdRows = await aliasIdDb.find({}, { projection: { label: 1 } }).toArray()
const aliasIdExact: Equal<typeof aliasIdRows, { key: ObjectId; label: string }[]> = true
void aliasIdExact
const aliasIdExclusion = aliasIdDb.find({}, { projection: { key: 1, label: 0 } })
const aliasIdExclusionExact: Equal<
  Awaited<ReturnType<typeof aliasIdExclusion.toArray>>[number],
  { key: ObjectId }
> = true
void aliasIdExclusionExact
const separateIdOrders = collection("separate-id-orders", {
  key: objectId("_id"),
  id: string(),
  label: string(),
})
const separateIdDb = mongoshape(nativeDb, { schema: { separateIdOrders } }).separateIdOrders
const separateIdRows = separateIdDb.find({}, { projection: { key: 1, label: 0 } }).toArray()
const separateIdExact: Equal<
  Awaited<typeof separateIdRows>[number],
  { key: ObjectId; id: string }
> = true
void separateIdExact
// @ts-expect-error An ordinary application id is not the root MongoDB _id.
void separateIdDb.find({}, { projection: { id: 1, label: 0 } })
// @ts-expect-error An empty projection is not a full read.
void db.shopOrders.find({}, { projection: {} })
for await (const postalRow of projectionDb.find(
  {},
  { projection: { id: 0, "shipping.postalCode": 1 } },
)) {
  const postalRowExact: Equal<typeof postalRow, { shipping?: { postalCode: string } }> = true
  void postalRowExact
}
// @ts-expect-error Whole address and a child path overlap.
void projectionDb.find({}, { projection: { shipping: 1, "shipping.postalCode": 1 } })
// @ts-expect-error Arrays can only be included or excluded whole.
void projectionDb.find({}, { projection: { "tags.0": 1 } })
