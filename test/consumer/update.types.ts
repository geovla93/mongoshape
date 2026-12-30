import { paymentOrdersBound, type Equal, readSession, db, nativeDb } from "./fixtures.types.js"
import { ObjectId, Decimal128, UUID } from "mongodb"
import {
  collection,
  objectId,
  number,
  decimal128,
  string,
  date,
  object,
  array,
  oneOf,
  uuid,
  mongoshape,
} from "mongoshape"

const paymentUpdate = paymentOrdersBound.updateOne(
  { customerId: "c1" },
  { $set: { status: "paid" } },
)
const updateResultExact: Equal<
  Awaited<typeof paymentUpdate>,
  { matchedCount: number; modifiedCount: number }
> = true
void updateResultExact
const paymentUpsert = paymentOrdersBound.updateOne(
  { customerId: "c1" },
  { $set: { status: "paid" } },
  { upsert: true },
)
const paymentUpsertId: ObjectId | null = (await paymentUpsert).upsertedId
void paymentUpsertId
const paymentUpsertCount: number = (await paymentUpsert).upsertedCount
void paymentUpsertCount
// @ts-expect-error $setOnInsert requires an upsert option.
void paymentOrdersBound.updateOne({ customerId: "c1" }, { $setOnInsert: { status: "open" } })
void paymentOrdersBound.updateOne(
  { customerId: "c1" },
  // @ts-expect-error A custom root ID in $setOnInsert must match the declared identifier type.
  { $setOnInsert: { id: "wrong", status: "open" } },
  { upsert: true },
)
void paymentOrdersBound.updateOne({ customerId: "c1" }, { $set: { status: "paid" } })
void paymentOrdersBound.updateMany({}, { $set: { status: "paid" } })
const replacementOrders = collection("replacement-orders", {
  id: string("_id"),
  label: string("display_label"),
  status: string().default("open"),
  optionalNote: string().optional(),
})
const replacementBound = mongoshape(nativeDb, { schema: { replacementOrders } }).replacementOrders
const replacement = replacementBound.replaceOne(
  { id: { $eq: "order-1" } },
  { label: "Order", status: "paid" },
)
const replacementResult: Equal<
  Awaited<typeof replacement>,
  { matchedCount: number; modifiedCount: number }
> = true
void replacementResult
const replacementUpsert = replacementBound.replaceOne(
  { $and: [{ id: "order-2" }] },
  { label: "New", status: "open" },
  { upsert: true, session: readSession },
)
const replacementUpsertId: string | null = (await replacementUpsert).upsertedId
void replacementUpsertId
const generatedIdReplacement = collection("generated-id-replacement", {
  _id: objectId(),
  label: string(),
})
const generatedIdResult = await mongoshape(nativeDb, {
  schema: { generatedIdReplacement },
}).generatedIdReplacement.replaceOne({ label: "new" }, { label: "new" }, { upsert: true })
const generatedId: ObjectId | null = generatedIdResult.upsertedId
void generatedId
const uuidReplacement = collection("uuid-replacement", { id: uuid("_id"), label: string() })
const uuidReplacementBound = mongoshape(nativeDb, { schema: { uuidReplacement } }).uuidReplacement
const uuidResult = await uuidReplacementBound.replaceOne(
  { id: new UUID() },
  { label: "new" },
  { upsert: true },
)
const uuidResultId: UUID | null = uuidResult.upsertedId
void uuidResultId
// @ts-expect-error UUID replacement upserts need an ID equality filter.
void uuidReplacementBound.replaceOne({ label: "new" }, { label: "new" }, { upsert: true })
void replacementBound.replaceOne(
  // @ts-expect-error A range on a custom ID cannot determine the upserted ID.
  { id: { $gte: "order-1" } },
  { label: "new", status: "open" },
  { upsert: true },
)
void replacementBound.replaceOne(
  { $and: [{ id: { $eq: "order-1", $ne: "order-2" } }] },
  { label: "new", status: "open" },
  { upsert: true },
)
void replacementBound.replaceOne(
  // @ts-expect-error Replacement upserts require an equality on the declared root ID.
  { label: "New" },
  { label: "New", status: "open" },
  { upsert: true },
)
// @ts-expect-error Replacement fields with insert defaults are still required.
void replacementBound.replaceOne({ id: "order-1" }, { label: "Incomplete" })
void replacementBound.replaceOne(
  { id: "order-1" },
  // @ts-expect-error Replacement inputs cannot provide the immutable root ID.
  { id: "different", label: "Order", status: "open" },
)
void replacementBound.replaceOne(
  { id: "order-1" },
  // @ts-expect-error Replacement inputs reject undeclared fields.
  { label: "Order", status: "open", legacy: true },
)
// @ts-expect-error replaceOne requires a visibly non-empty filter.
void replacementBound.replaceOne({}, { label: "Order", status: "open" })
const deleteOneCount: Equal<Awaited<ReturnType<typeof paymentOrdersBound.deleteOne>>, number> = true
const deleteManyCount: Equal<
  Awaited<ReturnType<typeof paymentOrdersBound.deleteMany>>,
  number
> = true
void deleteOneCount
void deleteManyCount
void paymentOrdersBound.deleteOne({ customerId: "c1" }, { session: readSession })
void paymentOrdersBound.deleteMany({}, { session: readSession })
// @ts-expect-error deleteOne requires a visibly non-empty filter.
void paymentOrdersBound.deleteOne({})
// @ts-expect-error Explicit undefined is not omission in a partial update.
void paymentOrdersBound.updateOne({ customerId: "c1" }, { $set: { status: undefined } })
// @ts-expect-error Every update needs a non-empty operator.
void paymentOrdersBound.updateOne({ customerId: "c1" }, {})
// @ts-expect-error Every update operator needs at least one path.
void paymentOrdersBound.updateOne({ customerId: "c1" }, { $set: {} })
// @ts-expect-error updateOne requires a visibly non-empty filter.
void paymentOrdersBound.updateOne({}, { $set: { status: "paid" } })
// @ts-expect-error Payment updates require a filter.
void db.shopOrders.updateOne()
// @ts-expect-error Required fields cannot be unset.
void db.shopOrders.updateOne({ customerId: "c1" }, { $unset: { amount: 1 } })
// @ts-expect-error The immutable root ID cannot be changed.
void db.shopOrders.updateOne({ customerId: "c1" }, { $set: { id: new ObjectId() } })
// @ts-expect-error Increment values must match numeric field types.
void db.shopOrders.updateOne({ customerId: "c1" }, { $inc: { amount: "1" } })
const partialUpdateShape = collection("partial-update-shape", {
  id: objectId("_id"),
  amount: number(),
  amountDecimal: decimal128(),
  updatedAt: date("updated_at"),
  nullableAmount: number().nullable(),
  optionalAmount: number().optional(),
  note: string().optional().default("new"),
  box: object({
    id: objectId("_id"),
    innerCode: string("inner_code"),
    count: number(),
    optionalLabel: string().optional(),
  }),
  maybeBox: object({ label: string() }).nullable(),
  optionalBox: object({ label: string() }).optional(),
  shipping: object({
    postalCode: string(),
    labels: array("label_list", string()),
    details: object({ label: string() }).optional(),
  })
    .nullable()
    .optional(),
  guardedBox: object({
    label: string(),
    count: number(),
    optionalLabel: string().optional(),
  })
    .nullable()
    .optional(),
  tags: array(oneOf(["sale", "paid"])),
  addresses: array(object({ postalCode: string("postal_code") })),
  nullableNote: string().nullable(),
  nullableAddresses: array(object({ postalCode: string("postal_code") }).nullable()),
  optionalAddresses: array(object({ postalCode: string("postal_code") })).optional(),
})
const partialUpdateBound = mongoshape(nativeDb, {
  schema: { partialUpdateShape },
}).partialUpdateShape
const positionalTypeShape = collection("positional-type-shape", {
  id: objectId("_id"),
  names: array(object({ name: string() })),
  scores: array(object({ score: number() })),
  groups: array(object({ items: array(object({ label: string() })) })),
})
const positionalTypeBound = mongoshape(nativeDb, {
  schema: { positionalTypeShape },
}).positionalTypeShape
void positionalTypeBound.updateOne(
  { id: new ObjectId() },
  { $set: { "names.$[name].name": "Ada" } },
  { arrayFilters: [{ "name.name": "before" }] },
)
void positionalTypeBound.updateOne(
  { id: new ObjectId() },
  // @ts-expect-error Positional update paths cannot be used with upsert.
  { $set: { "names.$[].name": "Ada" } },
  { upsert: true },
)
void positionalTypeBound.updateOne(
  { id: new ObjectId() },
  { $set: { "groups.$[].items.$[item].label": "ready" } },
  { arrayFilters: [{ "item.label": "before" }] },
)
void positionalTypeBound.updateOne(
  { id: new ObjectId() },
  { $set: { "names.$[name].name": "Ada" } },
  // @ts-expect-error Filter fields must come from this update path's array element.
  { arrayFilters: [{ "name.score": { $gt: 1 } }] },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $set: { "box.innerCode": "x" } },
  { session: readSession },
)
void partialUpdateBound.updateOne(
  { optionalAddresses: { $exists: true } },
  { $set: { "optionalAddresses.$[].postalCode": "10001" } },
)
// @ts-expect-error Positional updates require a guard for an optional array parent.
void partialUpdateBound.updateOne({}, { $set: { "optionalAddresses.$[].postalCode": "10001" } })
void partialUpdateBound.updateOne(
  { guardedBox: { $hasValue: true } },
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateMany(
  { $and: [{ amount: 1 }, { guardedBox: { $ne: null } }] },
  { $inc: { "guardedBox.count": 1 }, $unset: { "guardedBox.optionalLabel": 1 } },
)
const savedGuardedFilter = { guardedBox: { $hasValue: true } } as const
void partialUpdateBound.updateOne(savedGuardedFilter, { $set: { "guardedBox.label": "x" } })
const makeGuardedFilter = () => ({ guardedBox: { $hasValue: true } }) as const
void partialUpdateBound.updateMany(makeGuardedFilter(), { $set: { "guardedBox.label": "x" } })
void partialUpdateBound.updateOne(
  {
    optionalBox: {
      // @ts-expect-error `$ne: null` only guards a nullable parent, not an optional-only parent.
      $ne: null,
    },
  },
  { $set: { "optionalBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  // @ts-expect-error Every optional ancestor needs its own parent condition.
  { $set: { "shipping.details.label": "x" } },
)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  // @ts-expect-error An adequate parent guard does not change postalCode's string type.
  { $set: { "shipping.postalCode": 11527 } },
)
const unionInsideGuard = {
  guardedBox: { $hasValue: true } as { $hasValue: true } | { $ne: null },
}
void partialUpdateBound.updateOne(unionInsideGuard, { $set: { "guardedBox.label": "x" } })
const mutuallyExclusiveSetMaps: {
  $set: { guardedBox: { label: string; count: number } } | { "guardedBox.label": string }
} = { $set: { "guardedBox.label": "x" } }
void partialUpdateBound.updateOne({ guardedBox: { $hasValue: true } }, mutuallyExclusiveSetMaps)
const conditionalAndGuard = {
  $and: [
    { amount: 1 },
    Math.random() > 0.5 ? ({ guardedBox: { $hasValue: true } } as const) : ({ amount: 2 } as const),
  ],
} as const
// @ts-expect-error A possibly absent guard inside $and is not unconditional.
void partialUpdateBound.updateOne(conditionalAndGuard, { $set: { "guardedBox.label": "x" } })
void partialUpdateBound.updateOne(
  {
    $and: [
      { amount: 1 },
      Math.random() > 0.5
        ? ({ guardedBox: { $hasValue: true } } as const)
        : ({ amount: 2 } as const),
      { guardedBox: { $hasValue: true } },
    ],
  },
  { $set: { "guardedBox.label": "x" } },
)
const nestedSetAlternative = {
  $set: { "guardedBox.label": "x" } as { "guardedBox.label": string } | { note: string },
}
// @ts-expect-error Every possible $set map must be checked for nested guards.
void partialUpdateBound.updateOne({ amount: 1 }, nestedSetAlternative)
// @ts-expect-error A nested update requires a parent guard.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "guardedBox.label": "x" } })
void partialUpdateBound.updateOne(
  { guardedBox: { $exists: true } },
  // @ts-expect-error A nullable parent needs $hasValue: true or $ne: null.
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  // @ts-expect-error A widened guard cannot establish a nested update precondition.
  { guardedBox: { $hasValue: true as boolean } },
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  { $or: [{ guardedBox: { $hasValue: true } }, { amount: 1 }] },
  // @ts-expect-error Guards inside OR do not constrain every possible match.
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  { $and: [{ amount: 1 }, { $or: [{ guardedBox: { $hasValue: true } }, { amount: 2 }] }] },
  // @ts-expect-error A conditional guard inside AND is not unconditional.
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne(
  { $or: [{ guardedBox: { $hasValue: true } }, { guardedBox: { $hasValue: true } }] },
  // @ts-expect-error Repeating a parent guard only inside every OR branch is not sufficient.
  { $set: { "guardedBox.label": "x" } },
)
const makeConditionalGuard = () =>
  Math.random() > 0.5 ? ({ guardedBox: { $hasValue: true } } as const) : ({ amount: 1 } as const)
void partialUpdateBound.updateMany(
  makeConditionalGuard(),
  // @ts-expect-error Every possible function-returned filter needs the guard.
  { $set: { "guardedBox.label": "x" } },
)
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "box.id": new ObjectId() } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $set: { box: { id: new ObjectId(), innerCode: "complete", count: 2 } } },
)
// @ts-expect-error A whole embedded value must contain its required fields.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { box: {} } })
void partialUpdateBound.updateMany(
  {},
  {
    $set: {
      tags: ["sale"],
      addresses: [{ postalCode: "10558" }],
      nullableNote: null,
    },
    $unset: { note: 1 },
    $inc: { amount: 2 },
  },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $push: { addresses: { $each: [{ postalCode: "10558" }, { postalCode: "11527" }] } } },
)
void partialUpdateBound.updateOne(
  { addresses: { $elemMatch: { postalCode: "10558" } } },
  { $set: { "addresses.$.postalCode": "10001" } },
)
void partialUpdateBound.updateMany({}, { $set: { "addresses.$[].postalCode": "10001" } })
void partialUpdateBound.updateMany(
  {},
  { $set: { "addresses.$[address].postalCode": "10001" } },
  { arrayFilters: [{ "address.postalCode": "10558" }] },
)
void partialUpdateBound.updateMany(
  {},
  { $set: { "addresses.$[address].postalCode": "10001" } },
  // @ts-expect-error Array filter values use the declared array element field type.
  { arrayFilters: [{ "address.postalCode": 10558 }] },
)
// @ts-expect-error Positional child paths retain the embedded field type.
void partialUpdateBound.updateMany({}, { $set: { "addresses.$[].postalCode": 10558 } })
void partialUpdateBound.updateMany({}, { $addToSet: { tags: { $each: ["sale", "paid"] } } })
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { nullableAddresses: null } })
void partialUpdateBound.updateOne({ amount: 1 }, { $pull: { nullableAddresses: null } })
void partialUpdateBound.updateOne({ amount: 1 }, { $pull: { tags: { $in: ["sale", "paid"] } } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $pull: { addresses: { postalCode: { $in: ["10558", "11527"] } } } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error Batch members must match the declared array element type.
  { $push: { addresses: { $each: [{ postalCode: 2 }] } } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error $each modifiers cannot include document fields or other keys.
  { $push: { addresses: { $each: [{ postalCode: "10558" }], postalCode: "11527" } } },
)
// @ts-expect-error $each modifiers require an array payload.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { tags: { $each: "sale" } } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error Embedded $pull operands must be valid element conditions.
  { $pull: { addresses: { postalCode: { $gte: 2 } } } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  {
    $mul: { amountDecimal: Decimal128.fromString("1.5") },
    $min: { amount: 4 },
    $max: { nullableAmount: null },
    $currentDate: { updatedAt: true },
  },
)
// @ts-expect-error Comparison operators cannot change the immutable root ID.
void partialUpdateBound.updateOne({ amount: 1 }, { $min: { id: new ObjectId() } })
// @ts-expect-error Comparison operands must match the declared scalar field type.
void partialUpdateBound.updateOne({ amount: 1 }, { $max: { amount: "4" } })
// @ts-expect-error Multiplication operands must match a required numeric field.
void partialUpdateBound.updateOne({ amount: 1 }, { $mul: { amount: "2" } })
// @ts-expect-error Optional numbers are not safe multiplication targets.
void partialUpdateBound.updateOne({ amount: 1 }, { $mul: { optionalAmount: 2 } })
// @ts-expect-error Current date only accepts declared Date fields.
void partialUpdateBound.updateOne({ amount: 1 }, { $currentDate: { amount: true } })
void partialUpdateBound.updateOne(
  { guardedBox: { $hasValue: true } },
  { $max: { "guardedBox.count": 4 } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error One path cannot have two update operators.
  { $min: { amount: 1 }, $max: { amount: 2 } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error New operators share the existing cross-operator path conflict rule.
  { $set: { amount: 2 }, $mul: { amount: 3 } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error An optional nested parent needs an unconditional guard for every operator.
  { $min: { "shipping.postalCode": "10558" } },
)
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { tags: "sale" } })
const conditionalPushUpdate: { $push: { tags: "sale" } } | { $set: { amount: 2 } } =
  Math.random() > 0.5 ? { $push: { tags: "sale" } } : { $set: { amount: 2 } }
void partialUpdateBound.updateOne({ amount: 1 }, conditionalPushUpdate)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  { $push: { "shipping.labels": "fragile" } },
)
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { tags: "sale" } })
const conditionalAddToSetUpdate: { $addToSet: { tags: "sale" } } | { $set: { amount: 2 } } =
  Math.random() > 0.5 ? { $addToSet: { tags: "sale" } } : { $set: { amount: 2 } }
void partialUpdateBound.updateMany({ amount: 1 }, conditionalAddToSetUpdate)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  { $addToSet: { "shipping.labels": "fragile" } },
)
// @ts-expect-error Add-to-set values must match the array element type.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { tags: 1 } })
// @ts-expect-error Add-to-set values must preserve array element choices.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { tags: "other" } })
// @ts-expect-error Array fields cannot be add-to-set scalar targets.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { amount: 1 } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error A path cannot be pushed and add-to-set in one update.
  { $push: { tags: "sale" }, $addToSet: { tags: "sale" } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error A path cannot be set and add-to-set in one update.
  { $set: { tags: ["sale"] }, $addToSet: { tags: "sale" } },
)
void partialUpdateBound.updateOne(
  { shipping: { $hasValue: true } },
  // @ts-expect-error A parent and its child cannot be updated together.
  { $set: { shipping: { postalCode: "x", labels: [] } }, $addToSet: { "shipping.labels": "x" } },
)
// @ts-expect-error Dotted add-to-set targets require an unconditional parent guard.
void partialUpdateBound.updateOne({ amount: 1 }, { $addToSet: { "shipping.labels": "x" } })
// @ts-expect-error Push values must match the array element type.
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { tags: 1 } })
// @ts-expect-error Push values must preserve array element choices.
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { tags: "other" } })
// @ts-expect-error Array fields cannot be pushed as a scalar target.
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { amount: 1 } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error A path cannot be pushed and set in the same update.
  { $push: { tags: "sale" }, $set: { tags: ["sale"] } },
)
// @ts-expect-error Dotted push targets require an unconditional parent guard.
void partialUpdateBound.updateOne({ amount: 1 }, { $push: { "shipping.labels": "fragile" } })
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $unset: { "box.optionalLabel": 1 }, $inc: { "box.count": 1 } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error Parent and child update paths overlap.
  { $set: { box: { innerCode: "x", count: 1 }, "box.innerCode": "y" } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  // @ts-expect-error Paths repeated across operators are rejected.
  { $set: { "box.count": 2 }, $inc: { "box.count": 1 } },
)
void partialUpdateBound.updateOne(
  { amount: 1 },
  { $inc: { amountDecimal: Decimal128.fromString("1.5") } },
)
// @ts-expect-error Nested updates cannot cross nullable parents.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "maybeBox.label": "x" } })
// @ts-expect-error Nested updates cannot cross optional parents.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "optionalBox.label": "x" } })
// @ts-expect-error Whole array element paths are unsupported.
void partialUpdateBound.updateOne({ amount: 1 }, { $set: { "tags.0": "x" } })
// @ts-expect-error Required numeric fields cannot be unset.
void partialUpdateBound.updateOne({ amount: 1 }, { $unset: { amount: 1 } })
// @ts-expect-error Nullable numeric fields cannot be incremented.
void partialUpdateBound.updateOne({ amount: 1 }, { $inc: { amountDecimal: null } })
// @ts-expect-error Nullable numeric fields cannot be incremented.
void partialUpdateBound.updateOne({ amount: 1 }, { $inc: { nullableAmount: 1 } })
// @ts-expect-error Optional numeric fields cannot be incremented.
void partialUpdateBound.updateOne({ amount: 1 }, { $inc: { optionalAmount: 1 } })
const savedUpdate = { $set: { status: "paid", statuz: "paid" } } as const
// @ts-expect-error Saved updates reject extra keys at the consuming call.
void paymentOrdersBound.updateOne({ customerId: "c1" }, savedUpdate)
const makeUpdate = () => ({ $set: { status: "paid", statuz: "paid" } }) as const
// @ts-expect-error Function-returned updates reject extra keys at the consuming call.
void paymentOrdersBound.updateOne({ customerId: "c1" }, makeUpdate())
const savedFilter = { status: "paid", statuz: "paid" } as const
// @ts-expect-error Saved filters reject extra keys at the consuming call.
void paymentOrdersBound.updateMany(savedFilter, { $set: { status: "paid" } })
const makeFilter = () => ({ status: "paid", statuz: "paid" }) as const
// @ts-expect-error Function-returned filters reject extra keys at the consuming call.
void paymentOrdersBound.updateMany(makeFilter(), { $set: { status: "paid" } })
const updateAlternatives =
  Math.random() > 0.5
    ? ({ $set: { status: "paid" } } as const)
    : ({ $set: { status: "paid", statuz: "paid" } } as const)
// @ts-expect-error Every visible update alternative must be valid.
void paymentOrdersBound.updateMany({ customerId: "c1" }, updateAlternatives)
const validUpdateAlternatives =
  Math.random() > 0.5 ? ({ $set: { amount: 1 } } as const) : ({ $inc: { amount: 1 } } as const)
void partialUpdateBound.updateMany({}, validUpdateAlternatives)
