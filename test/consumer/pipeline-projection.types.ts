import { db, type Equal, type Expected, nativeDb, paymentOrdersBound } from "./fixtures.types.js"
import { qualifyingPaidTotals, rankedPaidTotals, zeroOrOne } from "./aggregation.types.js"
import { projectionDb } from "./projection.types.js"
import { ObjectId } from "mongodb"
import { collection, objectId, string, number, mongoshape, object } from "mongoshape"
import { session } from "./insert.types.js"

const lazyFind = db.shopOrders.find()
const lazyFindRows = lazyFind.toArray()
const lazyFindElement: Equal<Awaited<typeof lazyFindRows>[number], Expected> = true
void lazyFindElement
const firstLazyRow = (await lazyFindRows)[0]
if (firstLazyRow) void firstLazyRow.amount
for await (const lazyFindRow of lazyFind) {
  const lazyFindIterationType: Equal<typeof lazyFindRow, Expected> = true
  void lazyFindIterationType
  void lazyFindRow.amount
}

const rankedPaidOrders = qualifyingPaidTotals.project({ _id: 0, customerId: "$_id", total: 1 })
const renamedPaidRows = rankedPaidOrders.toArray()
const renamedPaidRowsExact: Equal<
  Awaited<typeof renamedPaidRows>,
  { customerId: string; total: number }[]
> = true
void renamedPaidRowsExact
async function assertRankedIterationType() {
  for await (const row of rankedPaidTotals) {
    const rowExact: Equal<typeof row, { customerId: string; total: number }> = true
    void rowExact
  }
}
void assertRankedIterationType
const idOnlyAggregateRows = qualifyingPaidTotals.project({ _id: 1 }).toArray()
const idOnlyAggregateRowsExact: Equal<Awaited<typeof idOnlyAggregateRows>, { _id: string }[]> = true
void idOnlyAggregateRowsExact
const idOnlyApplicationRows = projectionDb.aggregate().project({ id: 1 }).toArray()
const idOnlyApplicationRowsExact: Equal<
  Awaited<typeof idOnlyApplicationRows>,
  { id: ObjectId }[]
> = true
void idOnlyApplicationRowsExact
const idAndExcludedAmountRows = projectionDb.aggregate().project({ id: 1, amount: 0 }).toArray()
const idAndExcludedAmountExact: Equal<
  Awaited<typeof idAndExcludedAmountRows>,
  { id: ObjectId; customerId: string; shipping?: { postalCode: string } | null; tags: string[] }[]
> = true
void idAndExcludedAmountExact
// @ts-expect-error A mapped root ID must use its declared application name.
projectionDb.aggregate().project({ _id: 1 })
const underscoreIdOrders = collection("pipeline-underscore-id", {
  _id: objectId(),
  label: string(),
  amount: number(),
})
const underscoreIdOnly = mongoshape(nativeDb, { schema: { underscoreIdOrders } })
  .underscoreIdOrders.aggregate()
  .project({ _id: 1 })
  .toArray()
const underscoreIdOnlyExact: Equal<Awaited<typeof underscoreIdOnly>, { _id: ObjectId }[]> = true
void underscoreIdOnlyExact
const legacyIdOrders = collection("pipeline-legacy-id", {
  id: objectId("_id"),
  _id: string("legacy"),
  amount: number(),
})
const legacyIdPipeline = mongoshape(nativeDb, {
  schema: { legacyIdOrders },
}).legacyIdOrders.aggregate()
const legacyIdOnlyRows = legacyIdPipeline.project({ id: 0, _id: 1 }).toArray()
const legacyIdOnlyRowsExact: Equal<Awaited<typeof legacyIdOnlyRows>, { _id: string }[]> = true
void legacyIdOnlyRowsExact
const legacyIdWithRootRows = legacyIdPipeline.project({ _id: 1 }).toArray()
const legacyIdWithRootRowsExact: Equal<
  Awaited<typeof legacyIdWithRootRows>,
  { id: ObjectId; _id: string }[]
> = true
void legacyIdWithRootRowsExact
const excludedLegacyIdRows = legacyIdPipeline.project({ _id: 0 }).toArray()
const excludedLegacyIdRowsExact: Equal<
  Awaited<typeof excludedLegacyIdRows>,
  { id: ObjectId; amount: number }[]
> = true
void excludedLegacyIdRowsExact
// @ts-expect-error Excluding the legacy field cannot be combined with including amount.
legacyIdPipeline.project({ _id: 0, amount: 1 })
// @ts-expect-error Including the legacy field cannot be combined with excluding amount.
legacyIdPipeline.project({ _id: 1, amount: 0 })
// @ts-expect-error The legacy field still participates in mixed mode checks after dropping id.
legacyIdPipeline.project({ id: 0 }).project({ _id: 0, amount: 1 })
// @ts-expect-error A copy alias cannot be named _id.
legacyIdPipeline.project({ _id: "$amount" })
// @ts-expect-error The legacy field selection must be a single flag.
legacyIdPipeline.project({ _id: zeroOrOne })
const savedRename = { _id: 0, customerId: "$_id", total: 1 } as const
const savedRenameRows = qualifyingPaidTotals.project(savedRename).toArray()
const savedRenameRowsExpected: { customerId: string; total: number }[] = await savedRenameRows
void savedRenameRowsExpected
const chooseGroupedColumns = (includeTotal: boolean) =>
  includeTotal ? ({ _id: 0, total: 1 } as const) : ({ _id: 0, customerId: "$_id" } as const)
const selectedGroupedRows = qualifyingPaidTotals.project(chooseGroupedColumns(true)).toArray()
type SelectedGroupedRow = Awaited<typeof selectedGroupedRows>[number]
const selectedGroupedUnionExact: Equal<
  SelectedGroupedRow,
  { total: number } | { customerId: string }
> = true
const selectedGroupedRowExpected: { total: number } | { customerId: string } = (
  await selectedGroupedRows
)[0]!
void [selectedGroupedUnionExact, selectedGroupedRowExpected]
const renamedKeyByBranch = (useCustomerId: boolean) =>
  useCustomerId ? ({ _id: 0, label: "$_id" } as const) : ({ _id: 0, label: "$total" } as const)
const mixedAliasRows = qualifyingPaidTotals.project(renamedKeyByBranch(true)).toArray()
const mixedAliasExpected: ({ label: string } | { label: number })[] = await mixedAliasRows
void mixedAliasExpected
// @ts-expect-error A later filter must be valid for every projected branch sharing an alias.
qualifyingPaidTotals.project(renamedKeyByBranch(true)).match({ label: "customer" })
const totalSelectionByBranch = (includeTotal: boolean) =>
  includeTotal
    ? ({ _id: 0, customerId: "$_id", total: 1 } as const)
    : ({ _id: 0, customerId: "$_id" } as const)
void qualifyingPaidTotals.project(totalSelectionByBranch(true)).sort({ customerId: 1 })
// @ts-expect-error Sort must be valid in every visible projection alternative.
void qualifyingPaidTotals.project(totalSelectionByBranch(true)).sort({ total: 1 })
const firstCustomerProjection = qualifyingPaidTotals.project(totalSelectionByBranch(true))
const secondCustomerProjection = firstCustomerProjection.project({ customerId: 1 })
const secondCustomerRows = secondCustomerProjection.toArray()
const secondCustomerRowsAsExpected: { customerId: string }[] = await secondCustomerRows
const secondCustomerRow = secondCustomerRowsAsExpected[0]!
const secondCustomerName: string = secondCustomerRow.customerId
// @ts-expect-error The repeated projection removes the group total.
void secondCustomerRow.total
void secondCustomerName
const totalOrKey = (numeric: boolean) =>
  numeric ? ({ _id: 0, result: "$total" } as const) : ({ _id: 0, result: "$_id" } as const)
const heterogeneousTotals = qualifyingPaidTotals.project(totalOrKey(true))
const heterogeneousRepeated = heterogeneousTotals.project({ again: "$result" }).toArray()
const heterogeneousRepeatedExact: Equal<
  Awaited<typeof heterogeneousRepeated>,
  ({ again: number } | { again: string })[]
> = true
void heterogeneousRepeatedExact
// @ts-expect-error A shared numeric/string alias is not safe for a numeric filter.
heterogeneousTotals.match({ result: { $gte: 1 } })
// @ts-expect-error A shared numeric/string alias is not safe as a sum source.
heterogeneousTotals.group({ _id: null, sum: { $sum: "$result" } })
const nestedAlternatives = (useShipping: boolean) =>
  useShipping ? ({ id: 0, output: "$shipping" } as const) : ({ id: 0, output: "$billing" } as const)
const nestedProjectionOrders = collection("pipeline-nested-branches", {
  id: objectId("_id"),
  shipping: object("shipping_address", { postalCode: string("postal_code"), city: string() })
    .nullable()
    .optional(),
  billing: object("billing_address", { zip: number("zip_code") })
    .nullable()
    .optional(),
})
const nestedPipeline = mongoshape(nativeDb, { schema: { nestedProjectionOrders } })
  .nestedProjectionOrders.aggregate()
  .project(nestedAlternatives(true))
const nestedPipelineRows = nestedPipeline.toArray()
const nestedPipelineRowsExact: Equal<
  Awaited<typeof nestedPipelineRows>,
  ({ output?: { postalCode: string; city: string } | null } | { output?: { zip: number } | null })[]
> = true
void nestedPipelineRowsExact
// @ts-expect-error Nested output leaves are available only in the shipping alternative.
nestedPipeline.match({ "output.postalCode": "x" })
// @ts-expect-error Group references must exist in every nested alternative.
nestedPipeline.group({ _id: "$output.postalCode" })
// @ts-expect-error Copy references must exist in every nested alternative.
nestedPipeline.project({ postal: "$output.postalCode" })
const repeatedNestedPipeline = nestedPipeline.project({ output: 1 }).toArray()
const repeatedNestedExact: Equal<
  Awaited<typeof repeatedNestedPipeline>,
  Awaited<typeof nestedPipelineRows>
> = true
void repeatedNestedExact
// @ts-expect-error Logical filters cannot reference a leaf absent from one alternative.
nestedPipeline.match({ $or: [{ "output.postalCode": "x" }] })
// @ts-expect-error Logical filters cannot reference a leaf absent from one alternative.
nestedPipeline.match({ $and: [{ "output.postalCode": "x" }] })
const embeddedIdProjectionOrders = collection("pipeline-embedded-id", {
  id: objectId("_id"),
  embedded: object("embedded_doc", { _id: string(), label: string() }),
})
const embeddedIdProjectionRows = await mongoshape(nativeDb, {
  schema: { embeddedIdProjectionOrders },
})
  .embeddedIdProjectionOrders.aggregate()
  .project({ id: 0, "embedded.label": 1 })
  .toArray()
const embeddedIdProjectionExact: Equal<
  typeof embeddedIdProjectionRows,
  { embedded?: { label: string } }[]
> = true
// @ts-expect-error An embedded stored _id is not selected by default.
void embeddedIdProjectionRows[0]!.embedded._id
void embeddedIdProjectionExact
const optionalPipelineSelection: { total?: 1 } = {}
// @ts-expect-error Optional erased selections do not identify a complete projection branch.
qualifyingPaidTotals.project(optionalPipelineSelection)
const widenedPipelineFlag: { total: number } = { total: 1 }
// @ts-expect-error Nonliteral projection flags lose the selected row shape.
qualifyingPaidTotals.project(widenedPipelineFlag)
// @ts-expect-error The ID selection must be a single flag.
projectionDb.aggregate().project({ id: zeroOrOne })
const ambiguousIdProjection = { id: zeroOrOne, amount: 1 } as const
// @ts-expect-error A saved projection cannot include or exclude the ID with the same flag.
projectionDb.aggregate().project(ambiguousIdProjection)
void projectionDb.aggregate().project({ id: 0, amount: 1 })
void projectionDb.aggregate().project({ id: 1, amount: 1 })
const ambiguousGroupedIdProjection = () => ({ _id: zeroOrOne, total: 1 }) as const
// @ts-expect-error The grouped ID selection must be a single flag.
qualifyingPaidTotals.project(ambiguousGroupedIdProjection())
void qualifyingPaidTotals.project({ _id: 0, total: 1 })
const selectIdProjection = (includeId: boolean) =>
  includeId ? ({ id: 1, amount: 1 } as const) : ({ id: 0, amount: 1 } as const)
const selectIdQuery = projectionDb.aggregate().project(selectIdProjection(true))
const selectIdRows = await selectIdQuery.toArray()
const selectIdRowsExact: Equal<
  typeof selectIdRows,
  ({ amount: number } | { id: ObjectId; amount: number })[]
> = true
void selectIdRowsExact
for (const row of selectIdRows) {
  const amount: number = row.amount
  void amount
  // @ts-expect-error The ID only exists in one projection alternative.
  void row.id
  if ("id" in row) void row.id.toHexString()
}
for await (const row of selectIdQuery) {
  const amount: number = row.amount
  void amount
  // @ts-expect-error The ID only exists in one projection alternative.
  void row.id
  if ("id" in row) void row.id.toHexString()
}
// @ts-expect-error Sort must be valid in both ID projection alternatives.
void selectIdQuery.sort({ id: 1 })
void selectIdQuery.sort({ amount: 1 })
declare const amountFlagOrReference: 1 | "$customerId"
// @ts-expect-error A projected field cannot alternate between a flag and a copy reference.
projectionDb.aggregate().project({ amount: amountFlagOrReference })
void projectionDb.aggregate().project({ amount: "$customerId" })
// @ts-expect-error Later stages must work for every projection alternative.
qualifyingPaidTotals.project(chooseGroupedColumns(true)).match({ total: { $gte: 0 } })
const invalidProjectionAlternative = (includeAmount: boolean) =>
  includeAmount ? ({ _id: 0, total: 1 } as const) : ({ _id: 0, typo: 1 } as const)
// @ts-expect-error Every projection alternative is checked for undeclared fields.
qualifyingPaidTotals.project(invalidProjectionAlternative(true))
const overlappingProjectionAlternative = (overlap: boolean) =>
  overlap
    ? ({ id: 0, shipping: 1, "shipping.postalCode": 1 } as const)
    : ({ id: 0, shipping: 1 } as const)
// @ts-expect-error Every returned projection alternative is checked for overlapping paths.
projectionDb.aggregate().project(overlappingProjectionAlternative(true))
// @ts-expect-error Pipeline projections must be nonempty.
qualifyingPaidTotals.project({})
// @ts-expect-error Inclusion flags on undeclared output names are not field copies.
qualifyingPaidTotals.project({ typo: 1 })
// @ts-expect-error Unknown aliases cannot collide with the reserved group key.
qualifyingPaidTotals.project({ _id: "$_id" })
// @ts-expect-error Inclusion and exclusion modes cannot be mixed.
projectionDb.aggregate().project({ amount: 1, customerId: 0 })
const renamedFirst = (await renamedPaidRows)[0]!
// @ts-expect-error The order ID is dropped by the projection.
void renamedFirst.id
// @ts-expect-error The grouped key is renamed by the projection.
void renamedFirst._id
// @ts-expect-error The source ID was removed, so the stored-name spelling is unavailable.
qualifyingPaidTotals.project({ _id: 0 }).project({ _id: 1 })

const addressPipeline = projectionDb
  .aggregate()
  .project({ id: 0, destination: "$shipping", tags: 1 })
const copiedAddressRows = addressPipeline.toArray()
type CopiedAddressRow = Awaited<typeof copiedAddressRows>[number]
const copiedAddressKeys: Equal<keyof CopiedAddressRow, "destination" | "tags"> = true
const copiedAddressRowsExact: Equal<
  Awaited<typeof copiedAddressRows>,
  { destination?: { postalCode: string } | null; tags: string[] }[]
> = true
const copiedAddressRowsExpected: { destination?: { postalCode: string } | null; tags: string[] }[] =
  await copiedAddressRows
const copiedAddressValue: { postalCode: string } | null | undefined =
  copiedAddressRowsExpected[0]!.destination
for await (const copiedAddressRow of addressPipeline) {
  const copiedAddressIterationExact: Equal<
    typeof copiedAddressRow,
    { destination?: { postalCode: string } | null; tags: string[] }
  > = true
  void copiedAddressIterationExact
}
// @ts-expect-error The order ID is not in the projected pipeline row.
void copiedAddressRowsExpected[0]!.id
void [copiedAddressKeys, copiedAddressValue, copiedAddressRowsExact]
const copiedAddressPipeline = addressPipeline
  .project({ destination: 1 })
  .match({ "destination.postalCode": "10558" })
void copiedAddressPipeline
const dottedPipelineProjection = projectionDb.aggregate().project({ "shipping.postalCode": 1 })
const dottedPipelineRows = dottedPipelineProjection.toArray()
const dottedPipelineExpected: { id: ObjectId; shipping?: { postalCode: string } }[] =
  await dottedPipelineRows
void dottedPipelineExpected
const excludedNestedThenCopied = projectionDb
  .aggregate()
  .project({ "shipping.postalCode": 0 })
  .project({ id: 0, destination: "$shipping" })
const excludedNestedRows = excludedNestedThenCopied.toArray()
const excludedNestedExpected: { destination?: Record<string, never> | null }[] =
  await excludedNestedRows
void excludedNestedExpected
const copiedTagsRows = projectionDb.aggregate().project({ id: 0, selectedTags: "$tags" }).toArray()
const copiedTagsExpected: { selectedTags: string[] }[] = await copiedTagsRows
void copiedTagsExpected
// @ts-expect-error An inclusion copy drops unselected source fields.
projectionDb.aggregate().project({ id: 0, destination: "$shipping" }).match({ amount: 1 })
const copiedLeafRows = projectionDb
  .aggregate()
  .project({ id: 0, postal: "$shipping.postalCode" })
  .toArray()
type CopiedLeafRow = Awaited<typeof copiedLeafRows>[number]
const copiedLeafKeys: Equal<keyof CopiedLeafRow, "postal"> = true
const copiedLeafExact: Equal<CopiedLeafRow["postal"], string | undefined> = true
void [copiedLeafKeys, copiedLeafExact]

const conditionalAliasOrders = collection("pipeline-conditional-aliases", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  nickname: string().optional(),
  note: string().nullable(),
  amount: number(),
  shipping: object({ city: string() }).nullable().optional(),
})
export const conditionalAliases = mongoshape(nativeDb, {
  schema: { conditionalAliasOrders },
}).conditionalAliasOrders
export declare const chooseAlias: boolean
const optionalAlias = conditionalAliases
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$nickname" })
for (const row of await optionalAlias.toArray()) {
  const exact: Equal<typeof row.label, string | undefined> = true
  // @ts-expect-error The selected nickname can be absent.
  row.label.toUpperCase()
  // @ts-expect-error A possibly absent alias cannot be assigned to a string.
  const label: string = row.label
  if ("label" in row) row.label.toUpperCase()
  void [exact, label]
}
const repeatedAlias = optionalAlias.project({ renamed: "$label" })
for (const row of await repeatedAlias.toArray()) {
  const exact: Equal<typeof row.renamed, string | undefined> = true
  // @ts-expect-error Copying the alias again preserves its optionality.
  row.renamed.toUpperCase()
  if ("renamed" in row) row.renamed.toUpperCase()
  void exact
}
const nullableAlias = conditionalAliases
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$note" })
for (const row of await nullableAlias.toArray()) {
  const exact: Equal<typeof row.label, string | null> = true
  // @ts-expect-error The selected note can be null.
  row.label.toUpperCase()
  if (row.label !== null) row.label.toUpperCase()
  void exact
}
const optionalLeafAlias = conditionalAliases
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$shipping.city" })
for (const row of await optionalLeafAlias.toArray()) {
  const exact: Equal<typeof row.label, string | undefined> = true
  // @ts-expect-error The alias is absent when the selected city's parent is missing or null.
  row.label.toUpperCase()
  if ("label" in row) row.label.toUpperCase()
  void exact
}
const heterogeneousAlias = conditionalAliases
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$amount" })
// @ts-expect-error A numeric filter is invalid when the selected alias is a string.
heterogeneousAlias.match({ label: 5 })
void heterogeneousAlias.sort({ label: 1 })

declare const chooseOtherAlias: boolean
const independentAliases = conditionalAliases.aggregate().project({
  id: 0,
  label: chooseAlias ? "$customerId" : "$nickname",
  comment: chooseOtherAlias ? "$customerId" : "$note",
  amount: 1,
})
for await (const row of independentAliases) {
  const labelExact: Equal<typeof row.label, string | undefined> = true
  const commentExact: Equal<typeof row.comment, string | null> = true
  const amountExact: Equal<typeof row.amount, number> = true
  void [labelExact, commentExact, amountExact]
}
const requiredAlias = paymentOrdersBound
  .aggregate()
  .project({ id: 0, label: chooseAlias ? "$customerId" : "$status" })
for (const row of await requiredAlias.toArray()) {
  const exact: Equal<typeof row.label, string> = true
  row.label.toUpperCase()
  void exact
}
const correlatedAliasRows = conditionalAliases
  .aggregate()
  .project(
    chooseAlias
      ? { id: 0, marker: "$amount", label: "$nickname" }
      : { id: 0, marker: "$customerId", label: "$note" },
  )
  .toArray()
const correlatedAliasExact: Equal<
  Awaited<typeof correlatedAliasRows>[number],
  { marker: number; label?: string } | { marker: string; label: string | null }
> = true
void correlatedAliasExact

// @ts-expect-error A copied alias cannot reuse a stored name from a retained field.
projectionDb.aggregate().project({ shipping: 1, shipping_address: "$shipping" })
// @ts-expect-error A parent and its child cannot both be selected.
projectionDb.aggregate().project({ shipping: 1, "shipping.postalCode": 1 })
const emptyLazyFind = db.shopOrders.find({}, { session })
const emptyLazyFindRows = emptyLazyFind.toArray()
const emptyLazyFindElement: Equal<Awaited<typeof emptyLazyFindRows>[number], Expected> = true
void emptyLazyFindElement
// @ts-expect-error An explicit undefined filter is invalid; omit the argument for an unfiltered query.
void db.shopOrders.find(undefined)
// @ts-expect-error An explicit undefined filter remains invalid when options are supplied.
void db.shopOrders.find(undefined, { session })
// @ts-expect-error Find rejects unknown sort paths.
void db.shopOrders.find({}, { sort: { amount: -1, unknown: 1 } })
// @ts-expect-error FindOne does not accept page options.
void db.shopOrders.findOne({}, { skip: 1 })
// @ts-expect-error Lazy result indexing remains unchecked.
void (await lazyFindRows)[0].amount
