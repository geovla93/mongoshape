import {
  collection,
  objectId,
  string,
  number,
  oneOf,
  date,
  decimal128,
  boolean,
  mongoshape,
  InferCollectionSelect,
  object,
  array,
  InferQueryRow,
} from "mongoshape"
import { nativeDb, type Equal } from "./fixtures.types.js"
import { Decimal128, ObjectId } from "mongodb"

const filterOrders = collection("filter-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]),
  placedAt: date(),
  note: string().nullable(),
  price: decimal128(),
  enabled: boolean(),
})
const filterDb = mongoshape(nativeDb, { schema: { orders: filterOrders } }).orders
const mutableCustomerIds: string[] = ["c1", "c2"]
void filterDb.find({ customerId: { $in: mutableCustomerIds } })
const savedCustomer = (customerId: string) => ({ customerId })
const paidFilter = () =>
  ({ status: "paid" }) satisfies Partial<InferCollectionSelect<typeof filterOrders>>
const returnedCustomer = () => ({ customerId: "c2", status: "paid" }) as const
void filterDb.find(savedCustomer("c1"))
void filterDb.find(paidFilter())
void filterDb.find(returnedCustomer())
void filterDb.find({ amount: { $gte: 10, $lt: 50 }, placedAt: { $gte: new Date() } })
void filterDb.find({ id: { $gte: new ObjectId(), $lt: new ObjectId() } })
void filterDb.find({
  status: { $in: ["open", "paid"] },
  $and: [{ customerId: "c1" }, { amount: { $ne: 0 } }],
})
void filterDb.find({ $or: [{ customerId: "c1" }, { status: "paid" }] })
void filterDb.find({ $nor: [{ customerId: "c1" }, { status: "paid" }] })
const invalidNorFilter = () => ({ $nor: [{ $or: [{ customerId: "c1", statuz: true }] }] }) as const
// @ts-expect-error $nor branches reject invalid nested saved filters.
void filterDb.find(invalidNorFilter())
void filterDb.find({ customerId: { $regex: "^c", $options: "i" } })
void filterDb.find({ status: { $regex: "^open", $options: "i" } })
void filterDb.find({ customerId: { $not: { $eq: "c1" } } })
void filterDb.find({ note: { $not: { $isNull: true } } })
// @ts-expect-error $not requires at least one scalar operator.
void filterDb.find({ customerId: { $not: {} } })
interface OptionalRegexInput {
  $regex?: string
  $options?: string
}
declare const optionalRegexInput: OptionalRegexInput
// @ts-expect-error Saved optional regex inputs must prove that a pattern is present when options are supplied.
void filterDb.find({ customerId: optionalRegexInput })
interface RegexWithOptionalOptionsInput {
  $regex: string
  $options?: string
}
declare const regexWithOptionalOptions: RegexWithOptionalOptionsInput
void filterDb.find({ customerId: regexWithOptionalOptions })
interface FlagsWithoutPattern {
  $exists: boolean
  $options: string
}
declare const flagsWithoutPattern: FlagsWithoutPattern
// @ts-expect-error Saved option-bearing interfaces require a pattern.
void filterDb.find({ customerId: flagsWithoutPattern })
// @ts-expect-error Saved nested option-bearing interfaces require a pattern.
void filterDb.find({ customerId: { $not: flagsWithoutPattern } })
// @ts-expect-error ObjectId fields support ordered comparisons but not string patterns.
void filterDb.find({ id: { $regex: "^c" } })
void filterDb.find({
  customerId: { $gt: "c1" },
  placedAt: { $lte: new Date() },
  price: { $gt: Decimal128.fromString("1") },
})
void filterDb.find({ note: null, status: { $ne: "open" } })
void filterDb.find({ customerId: "c1" })
void filterDb.find({ customerId: { $regex: "c1" } })
// @ts-expect-error Regex options require a pattern, even alongside another operator.
void filterDb.find({ customerId: { $gt: "c1", $options: "i" } })
// @ts-expect-error A RegExp value is unsupported too.
void filterDb.find({ customerId: /c1/ })
void filterDb.find({ status: { $eq: "paid", $exists: true, $nin: ["open"] } })
const readonlyLogicalFilter = { $and: [{ customerId: "c1" }, { status: "paid" }] } as const
void filterDb.find(readonlyLogicalFilter)
const readonlyNestedLogicalFilter = {
  $and: [{ status: "paid" }, { $or: [{ customerId: "c1" }, { amount: { $gte: 1 } }] }],
} as const
void filterDb.find(readonlyNestedLogicalFilter)
const nestedExtraFilter = () =>
  ({
    $and: [
      { status: "paid" },
      { $or: [{ customerId: "c1" }, { amount: { $gte: 1 }, statuz: true }] },
    ],
  }) as const
// @ts-expect-error A saved nested branch rejects an extra field beside a valid filter.
void filterDb.find(nestedExtraFilter())
void filterDb.find({ note: null, status: "paid" })
void filterDb.find({ enabled: { $exists: true } })
// @ts-expect-error Boolean conditions do not support ordered operators, even beside $exists.
void filterDb.find({ enabled: { $exists: true, $gt: true } })
void filterDb.find({ note: { $eq: null } })
void filterDb.find({ note: { $ne: null } })
const presenceFilterOrders = collection("presence-filter-orders", {
  id: objectId("_id"),
  details: object({ label: string() }),
  tags: array(string()),
})
const presenceFilterDb = mongoshape(nativeDb, { schema: { orders: presenceFilterOrders } }).orders
void presenceFilterDb.find({ details: { $exists: false }, tags: { $exists: true } })
const membershipFilterDefinition = collection("membership-filter-orders", {
  id: objectId("_id"),
  tags: array(oneOf(["sale", "vip"]).nullable())
    .nullable()
    .optional(),
})
const membershipFilterBound = mongoshape(nativeDb, {
  schema: { orders: membershipFilterDefinition },
}).orders
void membershipFilterBound.find({ tags: { $all: ["sale", "vip"], $size: 2 } })
void membershipFilterBound.find({ tags: { $in: ["sale", "vip"] } })
void membershipFilterBound.find({ tags: { $nin: ["sale"] } })
void membershipFilterBound.find({ tags: { $all: ["sale"] as const, $size: 0 } })
void membershipFilterBound.find({ tags: { $size: 2_147_483_647 } })
const dynamicArraySize: number = Math.random() > 0.5 ? 2 : 3
void membershipFilterBound.find({ tags: { $size: dynamicArraySize } })
const allTagsFilter = { tags: { $all: ["sale", "vip"], $size: 2 } } as const
const mutableAllTags: ["sale", "vip"] = ["sale", "vip"]
void membershipFilterBound.find({ tags: { $all: mutableAllTags } })
void membershipFilterBound.findOne(allTagsFilter)
void membershipFilterBound.countDocuments(allTagsFilter)
void membershipFilterBound.distinct("id", allTagsFilter)
void membershipFilterBound.updateOne(allTagsFilter, { $set: { tags: ["sale"] } })
void membershipFilterBound.updateMany(allTagsFilter, { $set: { tags: ["sale"] } })
void membershipFilterBound.deleteOne(allTagsFilter)
void membershipFilterBound.deleteMany(allTagsFilter)
void membershipFilterBound.aggregate().match(allTagsFilter)
const elementFilterDefinition = collection("element-filter-orders", {
  id: objectId("_id"),
  addresses: array(
    object({
      country: oneOf(["GR", "US"]),
      postalCode: string("postal_code").nullable().optional(),
      priority: number(),
      details: object("location_details", { code: string("location_code") }).optional(),
    }),
  ),
  scores: array(number()).optional(),
  shipping: object({ postalCode: string("shipping_postal_code") })
    .nullable()
    .optional(),
})
const elementFilterBound = mongoshape(nativeDb, {
  schema: { orders: elementFilterDefinition },
}).orders
const requestedAddress = { country: "GR", postalCode: { $eq: "10558", $ne: "00000" } } as const
void elementFilterBound.find({ addresses: { $elemMatch: requestedAddress } })
void elementFilterBound.find({
  addresses: {
    $elemMatch: {
      $or: [
        { country: { $in: ["GR"] }, "details.code": { $eq: "A1" } },
        { country: { $nin: ["US"] }, postalCode: { $in: ["10558", "11527"] } },
      ],
    },
  },
})
void elementFilterBound.find({ scores: { $elemMatch: { $gte: 80, $lt: 90 } } })
void membershipFilterBound.find({ tags: { $elemMatch: { $in: [null] } } })
void membershipFilterBound.find({ tags: { $elemMatch: { $nin: [null] } } })
void membershipFilterBound.find({ tags: { $elemMatch: { $regex: "^s", $options: "i" } } })
void membershipFilterBound.find({ tags: { $elemMatch: { $not: { $eq: "sale" } } } })
void membershipFilterBound.find({ tags: { $elemMatch: { $exists: true } } })
void elementFilterBound.find({ addresses: { $elemMatch: { postalCode: { $exists: true } } } })
void elementFilterBound.find({ addresses: { $elemMatch: { postalCode: { $in: [null] } } } })
void elementFilterBound.find({
  addresses: { $elemMatch: { country: { $regex: "^G", $options: "i" } } },
})
const projectedElementBound = elementFilterBound.aggregate().project({ destinations: "$addresses" })
projectedElementBound.match({ destinations: { $elemMatch: { country: "GR" } } })
const projectedElementUnion =
  Math.random() > 0.5 ? ({ destinations: "$addresses" } as const) : ({ id: 1 } as const)
elementFilterBound
  .aggregate()
  .project(projectedElementUnion)
  .match({
    // @ts-expect-error A projected-row union is rejected if one alternative omits the array.
    destinations: { $elemMatch: { country: "GR" } },
  })
// @ts-expect-error One projected-row alternative does not contain this array.
void elementFilterBound.aggregate().project(projectedElementUnion).unwind("$destinations")
const unchangedElementRows = elementFilterBound.find({
  addresses: { $elemMatch: { country: "GR", postalCode: "10558" } },
})
type ExpectedElementReadRow = {
  id: ObjectId
  addresses: {
    country: "GR" | "US"
    postalCode?: string | null
    priority: number
    details?: { code: string }
  }[]
  scores?: number[]
  shipping?: { postalCode: string } | null
}
const unchangedElementRowExact: Equal<
  Awaited<ReturnType<typeof unchangedElementRows.toArray>>[number],
  ExpectedElementReadRow
> = true
const unwoundTags = membershipFilterBound.aggregate().unwind("$tags")
const unwoundTagRowExact: Equal<
  Awaited<ReturnType<typeof unwoundTags.toArray>>[number],
  { id: ObjectId; tags: "sale" | "vip" | null }
> = true
const unwoundTagHelperRowExact: Equal<
  InferQueryRow<typeof unwoundTags>,
  { id: ObjectId; tags: "sale" | "vip" | null }
> = true
const unwoundProjectionAlternatives =
  Math.random() > 0.5 ? ({ id: 1, tags: 1 } as const) : ({ other: "$id", tags: 1 } as const)
const unwoundRowAlternativesResult = membershipFilterBound
  .aggregate()
  .project(unwoundProjectionAlternatives)
  .unwind("$tags")
const unwoundRowAlternativesExact: Equal<
  InferQueryRow<typeof unwoundRowAlternativesResult>,
  | { id: ObjectId; tags: "sale" | "vip" | null }
  | { id: ObjectId; other: ObjectId; tags: "sale" | "vip" | null }
> = true
const unwoundAlternativesExpected: InferQueryRow<typeof unwoundRowAlternativesResult> =
  null as unknown as
    | { id: ObjectId; tags: "sale" | "vip" | null }
    | { id: ObjectId; other: ObjectId; tags: "sale" | "vip" | null }
void unwoundAlternativesExpected
void unwoundRowAlternativesExact
void unwoundTagRowExact
void unwoundTagHelperRowExact
const preservedTags = membershipFilterBound.aggregate().unwind("$tags", {
  preserveNullAndEmptyArrays: true,
})
type ExpectedPreservedTagRow = { id: ObjectId; tags?: "sale" | "vip" | null }
const preservedTagRowExact: Equal<
  InferQueryRow<typeof preservedTags>,
  ExpectedPreservedTagRow
> = true
const defaultTagsWithFalse = membershipFilterBound
  .aggregate()
  .unwind("$tags", { preserveNullAndEmptyArrays: false })
type ExpectedDefaultTagRow = { id: ObjectId; tags: "sale" | "vip" | null }
const defaultTagRowExact: Equal<
  InferQueryRow<typeof defaultTagsWithFalse>,
  ExpectedDefaultTagRow
> = true
declare const preserveAtRuntime: boolean
const maybePreservedTags = membershipFilterBound
  .aggregate()
  .unwind("$tags", { preserveNullAndEmptyArrays: preserveAtRuntime })
const maybePreservedTagRowExact: Equal<
  InferQueryRow<typeof maybePreservedTags>,
  ExpectedPreservedTagRow
> = true
// @ts-expect-error Preservation must be a boolean.
void membershipFilterBound.aggregate().unwind("$tags", { preserveNullAndEmptyArrays: "yes" })
// @ts-expect-error Explicit undefined is not a valid preservation flag.
void membershipFilterBound.aggregate().unwind("$tags", { preserveNullAndEmptyArrays: undefined })
const invalidUnwindOptions = membershipFilterBound
  .aggregate()
  // @ts-expect-error Unwind options reject extra keys.
  .unwind("$tags", { preserveNullAndEmptyArrays: true, extra: true })
declare const invalidUnwindOptionAlternative:
  | { readonly preserveNullAndEmptyArrays: true }
  | { readonly preserveNullAndEmptyArrays: false; readonly extra: true }
// @ts-expect-error Every alternative in a saved options union must be exact.
void membershipFilterBound.aggregate().unwind("$tags", invalidUnwindOptionAlternative)
void preservedTagRowExact
void defaultTagRowExact
void maybePreservedTagRowExact
void invalidUnwindOptions
void preservedTags.match({ tags: null })
void preservedTags.project({ id: 1, tags: 1 })
void preservedTags.group({ _id: "$tags", count: { $count: {} } })
const independentUnwindBound = mongoshape(nativeDb, {
  schema: {
    orders: collection("independent-unwind-orders", {
      id: objectId("_id"),
      required: array(string()),
      nullableContainer: array(string()).nullable(),
      nullableElement: array(string().nullable()),
    }),
  },
}).orders
const independentlyPreserved = independentUnwindBound
  .aggregate()
  .unwind("$required", { preserveNullAndEmptyArrays: true })
type ExpectedRequiredPreservedRow = {
  id: ObjectId
  required?: string
  nullableContainer: string[] | null
  nullableElement: (string | null)[]
}
const requiredPreservedExact: Equal<
  InferQueryRow<typeof independentlyPreserved>,
  ExpectedRequiredPreservedRow
> = true
const independentlyPreservedNullable = independentUnwindBound
  .aggregate()
  .unwind("$nullableContainer", { preserveNullAndEmptyArrays: true })
type ExpectedNullableContainerRow = {
  id: ObjectId
  required: string[]
  nullableContainer?: string | null
  nullableElement: (string | null)[]
}
const nullableContainerPreservedExact: Equal<
  InferQueryRow<typeof independentlyPreservedNullable>,
  ExpectedNullableContainerRow
> = true
const independentlyPreservedElement = independentUnwindBound
  .aggregate()
  .unwind("$nullableElement", { preserveNullAndEmptyArrays: true })
type ExpectedNullableElementRow = {
  id: ObjectId
  required: string[]
  nullableContainer: string[] | null
  nullableElement?: string | null
}
const nullableElementPreservedExact: Equal<
  InferQueryRow<typeof independentlyPreservedElement>,
  ExpectedNullableElementRow
> = true
void requiredPreservedExact
void nullableContainerPreservedExact
void nullableElementPreservedExact
const nestedArrayDefinition = collection("nested-array-orders", {
  id: objectId("_id"),
  groups: array(array(string())),
})
const nestedArrayBound = mongoshape(nativeDb, {
  schema: { orders: nestedArrayDefinition },
}).orders
// @ts-expect-error Unwind does not flatten arrays of arrays.
void nestedArrayBound.aggregate().unwind("$groups")
const unwindChoiceDefinition = collection("unwind-choice-orders", {
  id: objectId("_id"),
  tags: array(string()),
  aliases: array(oneOf(["primary", "secondary"])),
})
const unwindChoiceBound = mongoshape(nativeDb, {
  schema: { orders: unwindChoiceDefinition },
}).orders
declare const chosenArrayPath: "$tags" | "$aliases"
const chosenArrayRows = unwindChoiceBound.aggregate().unwind(chosenArrayPath).toArray()
type ExpectedChosenArrayRow =
  | { id: ObjectId; tags: string; aliases: ("primary" | "secondary")[] }
  | { id: ObjectId; tags: string[]; aliases: "primary" | "secondary" }
const chosenArrayRowExact: Equal<Awaited<typeof chosenArrayRows>[number], ExpectedChosenArrayRow> =
  true
void chosenArrayRowExact
void unwoundTags.group({ _id: "$tags", count: { $count: {} } })
// @ts-expect-error Unwind replaces the array with its element and removes array operators.
void unwoundTags.match({ tags: { $contains: "sale" } })
void membershipFilterBound.aggregate().match({ tags: { $contains: "sale" } })
void elementFilterBound.aggregate().unwind("$addresses").match({ "addresses.postalCode": "10558" })
// @ts-expect-error Dotted operands are not top-level arrays.
void elementFilterBound.aggregate().unwind("$addresses.postalCode")
// @ts-expect-error Unwind accepts a top-level array reference only.
void membershipFilterBound.aggregate().unwind("$tags.0")
// @ts-expect-error Unwind rejects an already scalar field.
void membershipFilterBound.aggregate().unwind("$id")
const broadUnwindReference: string = "$tags"
// @ts-expect-error Broad references cannot prove a legal array field.
void membershipFilterBound.aggregate().unwind(broadUnwindReference)
void unchangedElementRowExact
const alternativeWithoutAddresses =
  Math.random() > 0.5
    ? ({ addresses: { $elemMatch: { country: "GR" } } } as const)
    : ({ shipping: { $exists: true } } as const)
void elementFilterBound.find(alternativeWithoutAddresses)
const mixedNestedElementOperator = {
  addresses: { $elemMatch: { postalCode: { $eq: "10558", $in: ["x"] } } },
} as const
void elementFilterBound.find(mixedNestedElementOperator)
const invalidNestedElementAlternative =
  Math.random() > 0.5
    ? ({ addresses: { $elemMatch: { country: "GR" } } } as const)
    : ({ addresses: { $elemMatch: { country: "US", typo: true } } } as const)
// @ts-expect-error A union with one invalid element condition must be rejected.
void elementFilterBound.find(invalidNestedElementAlternative)
type AddressElementCondition = NonNullable<
  Parameters<typeof elementFilterBound.find>[0]["addresses"]
>["$elemMatch"]
const addressElementConditionProbe: AddressElementCondition = { country: "GR" }
void addressElementConditionProbe
// @ts-expect-error Element condition lookup keeps child keys exact.
const invalidAddressElementConditionProbe: AddressElementCondition = { country: "GR", typo: true }
void invalidAddressElementConditionProbe
void elementFilterBound.find({
  $or: [
    { addresses: { $elemMatch: { country: "GR" } } },
    { addresses: { $elemMatch: { country: "US" } } },
  ],
})
const savedElementAlternative =
  Math.random() > 0.5
    ? ({ $elemMatch: { country: "GR", postalCode: "10558" } } as const)
    : ({ $elemMatch: { country: "US", priority: { $gte: 2 } } } as const)
void elementFilterBound.find({ addresses: savedElementAlternative })
const invalidElementAlternatives =
  Math.random() > 0.5
    ? ({ $elemMatch: { country: "GR", postalCode: { $in: ["10558"] } } } as const)
    : ({ $elemMatch: { country: "US", typo: true } } as const)
// @ts-expect-error Every saved element-condition alternative must be valid.
void elementFilterBound.find({ addresses: invalidElementAlternatives })
void elementFilterBound.updateOne(
  { addresses: { $elemMatch: { country: "GR", postalCode: "10558" } } },
  // @ts-expect-error An element condition does not provide the required shipping parent guard.
  { $set: { "shipping.postalCode": "10558" } },
)
void elementFilterBound.updateOne(
  { shipping: { $not: { $hasValue: true } } },
  // @ts-expect-error A negated parent condition does not provide a nested update guard.
  { $set: { "shipping.postalCode": "10558" } },
)
// @ts-expect-error Element conditions must contain at least one field.
void elementFilterBound.find({ addresses: { $elemMatch: {} } })
// @ts-expect-error Element conditions reject unknown siblings.
void elementFilterBound.find({ addresses: { $elemMatch: { country: "GR", typo: true } } })
// @ts-expect-error Element conditions use application names.
void elementFilterBound.find({ addresses: { $elemMatch: { country: "GR", postal_code: "10558" } } })
void elementFilterBound.find({ addresses: { $elemMatch: { "details.code": "x" } } })
// @ts-expect-error Element conditions reject arrays and nested documents.
void elementFilterBound.find({ addresses: { $elemMatch: { country: ["GR"] } } })
void elementFilterBound.find({ addresses: { $elemMatch: { country: { $in: ["GR"] } } } })
// @ts-expect-error Scalar element comparisons use the array's declared element kind.
void elementFilterBound.find({ scores: { $elemMatch: { $gte: "80" } } })
// @ts-expect-error Membership values use the nullable array element kind.
void membershipFilterBound.find({ tags: { $elemMatch: { $in: ["pending"] } } })
// @ts-expect-error Non-nullable scalar elements reject null membership.
void elementFilterBound.find({ scores: { $elemMatch: { $in: [null] } } })
// @ts-expect-error Regex conditions require string or oneOf elements.
void elementFilterBound.find({ scores: { $elemMatch: { $regex: "^8" } } })
// @ts-expect-error Element negation cannot contain the non-native $isNull pseudo-operator.
void membershipFilterBound.find({ tags: { $elemMatch: { $not: { $isNull: true } } } })
// @ts-expect-error Nullable equality follows the child field nullability.
void elementFilterBound.find({ addresses: { $elemMatch: { country: null } } })
// @ts-expect-error Empty element logical branches are invalid.
void elementFilterBound.find({ addresses: { $elemMatch: { $or: [{}] } } })
// @ts-expect-error Embedded array elements cannot use scalar membership.
void elementFilterBound.find({ addresses: { $contains: { country: "GR" } } })
// @ts-expect-error $all must have at least one requested value.
void membershipFilterBound.find({ tags: { $all: [] } })
// @ts-expect-error $all excludes null even for nullable array elements.
void membershipFilterBound.find({ tags: { $all: [null] } })
// @ts-expect-error $all values must be declared element choices.
void membershipFilterBound.find({ tags: { $all: ["pending"] } })
const allTagsWithExtraKey = Object.assign(["sale"] as const, { extra: true })
// @ts-expect-error A saved $all tuple rejects visible named extra keys.
void membershipFilterBound.find({ tags: { $all: allTagsWithExtraKey } })
// @ts-expect-error array filter operators reject extra keys.
void membershipFilterBound.find({ tags: { $all: ["sale"], typo: true } })
// @ts-expect-error $size rejects negative literals.
void membershipFilterBound.find({ tags: { $size: -1 } })
// @ts-expect-error $size rejects fractional literals.
void membershipFilterBound.find({ tags: { $size: 1.5 } })
void membershipFilterBound.find({ tags: { $size: 3 } })
void membershipFilterBound.find({ tags: { $size: 999_999_999 } })
// @ts-expect-error $size rejects values over the server integer limit.
void membershipFilterBound.find({ tags: { $size: 2_147_483_648 } })
// @ts-expect-error $size rejects eleven-digit values beyond the server integer limit.
void membershipFilterBound.find({ tags: { $size: 10_000_000_000 } })
// @ts-expect-error $all is only available for arrays.
void membershipFilterBound.find({ id: { $all: ["sale"] } })
// @ts-expect-error Non-scalar fields only support presence checks.
void presenceFilterDb.find({ details: { $eq: { label: "x" } } })
// @ts-expect-error Non-scalar fields require a presence operator.
void presenceFilterDb.find({ tags: {} })
const savedMixedOperators = () => ({ amount: { $gt: 1, $bad: true } })
// @ts-expect-error A mixed condition checks unknown operators even when saved.
void filterDb.find(savedMixedOperators())
const savedCustomerTypo = { customerId: "x", statuz: "paid" }
// @ts-expect-error The saved filter diagnostic points to its extra field.
void filterDb.find(savedCustomerTypo)
// @ts-expect-error A mixed condition is rejected inside a logical branch.
void filterDb.find({ $and: [{ amount: { $gt: 1, $bad: true } }] })
const mixedOperatorUnion = (): { amount: { $gt: number; $bad: true } } | { status: "paid" } =>
  Math.random() > 0.5 ? { amount: { $gt: 1, $bad: true } } : { status: "paid" }
// @ts-expect-error Every alternative in a saved union is checked.
void filterDb.find(mixedOperatorUnion())
const scalarOperatorUnion = (): { amount: number } | { amount: { $gt: number; $bad: true } } =>
  Math.random() > 0.5 ? { amount: 1 } : { amount: { $gt: 1, $bad: true } }
// @ts-expect-error A scalar branch does not hide an invalid operator branch.
void filterDb.find(scalarOperatorUnion())
const nestedOperatorUnion = ():
  | { $and: readonly [{ status: "paid" }] }
  | {
      $or: readonly [{ customerId: string }, { customerId: { $in: string[]; $bad: true } }]
    } =>
  Math.random() > 0.5
    ? { $and: [{ status: "paid" }] }
    : { $or: [{ customerId: "c1" }, { customerId: { $in: ["c2"], $bad: true } }] }
// @ts-expect-error A bad operator in one nested returned alternative remains rejected.
void filterDb.find(nestedOperatorUnion())
// @ts-expect-error Empty scalar condition objects are invalid.
void filterDb.find({ amount: {} })
// @ts-expect-error Direct null equality is only valid for nullable fields.
void filterDb.find({ amount: null })
// @ts-expect-error $eq null is only valid for nullable fields.
void filterDb.find({ amount: { $eq: null } })
// @ts-expect-error $ne null is only valid for nullable fields.
void filterDb.find({ amount: { $ne: null } })
// @ts-expect-error $ne null is invalid for non-nullable oneOf fields too.
void filterDb.find({ status: { $ne: null } })
// @ts-expect-error Null cannot be included in nullable scalar membership.
void filterDb.find({ note: { $nin: [null] } })
// @ts-expect-error Ordering does not accept null on nullable scalars.
void filterDb.find({ note: { $gt: null } })
// @ts-expect-error An invalid extra operator stays rejected beside a valid operator.
void filterDb.find({ amount: { $exists: true, $bad: true } })
type FilterDocument = NonNullable<Awaited<ReturnType<typeof filterDb.findOne>>>
const paidFilterStatusUnion: Equal<FilterDocument["status"], "open" | "paid"> = true
void paidFilterStatusUnion
const paidRows = await filterDb.find(paidFilter()).toArray()
const paidRowsKeepStatusUnion: Equal<(typeof paidRows)[number]["status"], "open" | "paid"> = true
void paidRowsKeepStatusUnion
// @ts-expect-error Unknown sibling must remain rejected beside a valid filter.
void filterDb.find({ customerId: "c1", statuz: "paid" })
// @ts-expect-error Widened oneOf equality is unsafe.
void filterDb.find({ status: "pending" })
const widenedStatus: string = "paid"
// @ts-expect-error A widened status no longer carries the declared literal choice.
void filterDb.find({ status: widenedStatus })
const computedFilterKey: string = "status"
const computedFilter = { [computedFilterKey]: "paid" }
// @ts-expect-error An unnarrowed computed filter key loses the field selection.
void filterDb.find(computedFilter)
const returnedTypo = () => ({ customerId: "c1", statuz: "paid" })
// @ts-expect-error A typo remains rejected when returned from an ordinary function.
void filterDb.find(returnedTypo())
// @ts-expect-error findOne uses the same filter rules as find.
void filterDb.findOne({ status: "paid", statuz: "paid" })
// @ts-expect-error Membership items retain the scalar field type.
void filterDb.find({ amount: { $in: [1, "two"] } })
// @ts-expect-error Membership lists exclude null even when the field is nullable.
void filterDb.find({ note: { $in: ["memo", null] } })
// @ts-expect-error Empty logical tuples are rejected.
void filterDb.find({ $and: [] })
// @ts-expect-error Empty logical tuples are rejected for OR too.
void filterDb.find({ $or: [] })
// @ts-expect-error Invalid field in one OR alternative is rejected.
void filterDb.find({ $or: [{ customerId: "c1" }, { statuz: "paid" }] })
