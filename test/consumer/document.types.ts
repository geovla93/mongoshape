import {
  string,
  collection,
  objectId,
  number,
  oneOf,
  object,
  InferCollectionInput,
  mongoshape,
  InferCollectionSelect,
  array,
} from "mongoshape"
import { type Equal, nativeDb, type IsAny, db, orders } from "./fixtures.types.js"
import { ObjectId } from "mongodb"

const address = { postalCode: string("postal_code") }
const standardOrders = collection("standard-orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]).default("open"),
  shipping: object("shipping_address", address).nullable(),
})
type StandardInput = InferCollectionInput<typeof standardOrders>
const standardInputExact: Equal<
  StandardInput,
  {
    id?: ObjectId
    customerId: string
    amount: number
    status?: "open" | "paid"
    shipping?: { postalCode: string } | null
  }
> = true
void standardInputExact
const standardInput: StandardInput = { customerId: "c1", amount: 45 }
void standardInput
const savedStandardInput = {
  customerId: "c1",
  amount: 45,
  shipping: { postalCode: "x", extra: true },
}
void mongoshape(nativeDb, { schema: { standardOrders } }).standardOrders.insertOne(
  // @ts-expect-error Saved optional nullable embedded inputs reject nested extra keys.
  savedStandardInput,
)
type StandardSelect = InferCollectionSelect<typeof standardOrders>
const postalCodeIsNotAny: Equal<
  IsAny<NonNullable<StandardSelect["shipping"]>["postalCode"]>,
  false
> = true
void postalCodeIsNotAny
const standardSelectExact: Equal<
  StandardSelect,
  {
    id: ObjectId
    customerId: string
    amount: number
    status: "open" | "paid"
    shipping: { postalCode: string } | null
  }
> = true
void standardSelectExact
const changedAmount = collection("changed-amount", { id: objectId("_id"), amount: string() })
type ChangedAmount = InferCollectionInput<typeof changedAmount>
const changedAmountExact: Equal<ChangedAmount, { id?: ObjectId; amount: string }> = true
void changedAmountExact
type ChangedAmountSelect = InferCollectionSelect<typeof changedAmount>
const changedAmountSelectExact: Equal<ChangedAmountSelect, { id: ObjectId; amount: string }> = true
void changedAmountSelectExact
const embeddedId = collection("embedded-id", {
  id: objectId("_id"),
  address: object({ _id: objectId(), postalCode: string() }),
})
type EmbeddedIdInput = InferCollectionInput<typeof embeddedId>
// @ts-expect-error Embedded documents do not receive automatic IDs.
const missingEmbeddedId: EmbeddedIdInput = { address: { postalCode: "x" } }
void missingEmbeddedId
const addressed = collection("addressed", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]).default("open"),
  shipping: object("shipping_address", address).nullable().optional().default(null),
  billing: object(address),
})
type AddressedInput = InferCollectionInput<typeof addressed>
const addressedInput: AddressedInput = {
  customerId: "c1",
  amount: 45,
  billing: { postalCode: "x" },
}
void addressedInput
type AddressedSelect = InferCollectionSelect<typeof addressed>
const addressedSelectExact: Equal<
  AddressedSelect,
  {
    id: ObjectId
    customerId: string
    amount: number
    status: "open" | "paid"
    shipping?: { postalCode: string } | null
    billing: { postalCode: string }
  }
> = true
void addressedSelectExact
const arrayOrders = collection("array-orders", {
  id: objectId("_id"),
  tags: array(string().nullable()).nullable().optional(),
  strictTags: array(string()).nullable(),
  nonNullTags: array(string().nullable()).optional(),
  addresses: array(
    object({ postalCode: string("postal_code"), country: string().default("US") }),
  ).nullable(),
})
const defaultAddressArray = collection("default-address-array", {
  id: objectId("_id"),
  addresses: array(
    "address_list",
    object({
      postalCode: string("postal_code"),
      country: string().default("US"),
    }).nullable(),
  ).default([{ postalCode: "10100" }, null]),
})
type DefaultAddressInput = InferCollectionInput<typeof defaultAddressArray>
type DefaultAddressSelect = InferCollectionSelect<typeof defaultAddressArray>
const defaultAddressInputExact: Equal<
  DefaultAddressInput,
  { id?: ObjectId; addresses?: ({ postalCode: string; country?: string } | null)[] }
> = true
const defaultAddressSelectExact: Equal<
  DefaultAddressSelect,
  { id: ObjectId; addresses: ({ postalCode: string; country: string } | null)[] }
> = true
void defaultAddressInputExact
void defaultAddressSelectExact
type DefaultAddressElementInput = NonNullable<DefaultAddressInput["addresses"]>[number]
type DefaultAddressElementRead = DefaultAddressSelect["addresses"][number]
const inputAddressIsNotAny: Equal<
  IsAny<NonNullable<DefaultAddressElementInput>["postalCode"]>,
  false
> = true
const inputAddressElementIsNotAny: Equal<IsAny<DefaultAddressElementInput>, false> = true
const readAddressIsNotAny: Equal<
  IsAny<NonNullable<DefaultAddressElementRead>["country"]>,
  false
> = true
void inputAddressIsNotAny
void inputAddressElementIsNotAny
void readAddressIsNotAny
const exactAddressElement = { postalCode: "10100", extra: true }
void mongoshape(nativeDb, { schema: { defaultAddressArray } }).defaultAddressArray.insertOne({
  // @ts-expect-error Saved array elements reject nested extra keys.
  addresses: [exactAddressElement],
})
const nullableAddressValues = collection("nullable-address-values", {
  id: objectId("_id"),
  tags: array(string().nullable()),
  addresses: array(object({ postalCode: string() }).nullable()),
  defaultTags: array(string().nullable()).default([null]),
})
const nullableBound = mongoshape(nativeDb, {
  schema: { nullableAddressValues },
}).nullableAddressValues
void nullableBound.insertOne({ tags: [null, "sale"], addresses: [{ postalCode: "x" }, null] })
void nullableBound.insertOne({ tags: [null], addresses: [null] })
void nullableBound.insertOne({ tags: ["sale"], addresses: [{ postalCode: "x" }] })
type NullableArraySelect = InferCollectionSelect<typeof nullableAddressValues>
const directNullElement: NullableArraySelect["tags"] = [null]
const directStringElement: NullableArraySelect["tags"] = ["sale"]
const directEmpty: NullableArraySelect["tags"] = []
void directNullElement
void directStringElement
void directEmpty
// @ts-expect-error Nullable elements do not make the array itself nullable.
const directNullList: NullableArraySelect["tags"] = null
void directNullList
type ArrayInput = InferCollectionInput<typeof arrayOrders>
const arrayInputExact: Equal<
  ArrayInput,
  {
    id?: ObjectId
    tags?: (string | null)[] | null
    strictTags?: string[] | null
    nonNullTags?: (string | null)[]
    addresses?: { postalCode: string; country?: string }[] | null
  }
> = true
void arrayInputExact
const arrayInput: ArrayInput = {
  addresses: [{ postalCode: "10100" }],
  tags: [null],
  strictTags: null,
  nonNullTags: [],
}
void arrayInput
type ArrayInputAddress = NonNullable<ArrayInput["addresses"]>[number]
const inputCountryOptional: Equal<
  {} extends Pick<ArrayInputAddress, "country"> ? true : false,
  true
> = true
void inputCountryOptional
type ArraySelect = InferCollectionSelect<typeof arrayOrders>
type ArrayAddress = NonNullable<ArraySelect["addresses"]>[number]
const countryIsNotAny: Equal<IsAny<ArrayAddress["country"]>, false> = true
void countryIsNotAny
const arraySelectExact: Equal<
  ArraySelect,
  {
    id: ObjectId
    tags?: (string | null)[] | null
    strictTags: string[] | null
    nonNullTags?: (string | null)[]
    addresses: { postalCode: string; country: string }[] | null
  }
> = true
void arraySelectExact
const nullableElement: ArrayInput = { addresses: [], tags: [null, "sale"] }
const nullTags: ArrayInput = { addresses: [], strictTags: null, tags: null }
void nullableElement
void nullTags
void mongoshape(nativeDb, { schema: { arrayOrders } }).arrayOrders.insertOne({
  addresses: [],
  // @ts-expect-error Array string elements reject numbers at bound insertOne.
  tags: [42],
  strictTags: null,
  nonNullTags: [],
})
// @ts-expect-error Elements remain non-nullable when only the array is nullable.
const invalidElement: ArrayInput = { addresses: [], strictTags: [null] }
void invalidElement
// @ts-expect-error The array remains non-nullable when only its elements are nullable.
const invalidArray: ArrayInput = { addresses: [], nonNullTags: null }
void invalidArray
// @ts-expect-error The nested element type is not any.
const badAddress: ArrayInput = { addresses: [{ postalCode: 42 }], tags: [] }
void badAddress
const nestedDefaults = collection("nested-defaults", {
  id: objectId("_id"),
  shipping: object({ postalCode: string("postal_code"), country: string().default("US") }),
})
type NestedInput = InferCollectionInput<typeof nestedDefaults>
const nestedInput: NestedInput = { shipping: { postalCode: "x" } }
void nestedInput
type NestedSelect = InferCollectionSelect<typeof nestedDefaults>
const nestedSelectExact: Equal<
  NestedSelect,
  { id: ObjectId; shipping: { postalCode: string; country: string } }
> = true
void nestedSelectExact
// @ts-expect-error Root ID modifiers are forbidden.
collection("optional-root", { id: objectId("_id").optional(), value: string() })
// @ts-expect-error Root ID nullability is forbidden.
collection("nullable-root", { id: objectId("_id").nullable(), value: string() })
// @ts-expect-error Root ID defaults are forbidden.
collection("default-root", { id: objectId("_id").default(new ObjectId()), value: string() })
void mongoshape(nativeDb, { schema: { addressed } }).addressed.insertOne({
  customerId: "c1",
  amount: 45,
  // @ts-expect-error Extra keys inside a reusable embedded document are rejected.
  billing: { postalCode: "x", extra: true },
})
void mongoshape(nativeDb, { schema: { addressed } }).addressed.findOne({
  // @ts-expect-error Embedded documents are not accepted as whole-object filters.
  billing: { postalCode: "x" },
})
// @ts-expect-error required billing is not made optional by reusing its shape
const missingBilling: AddressedInput = { customerId: "c1", amount: 45 }
void missingBilling
// @ts-expect-error explicit undefined is not omission
const undefinedShipping: AddressedInput = {
  customerId: "c1",
  amount: 45,
  billing: { postalCode: "x" },
  shipping: undefined,
}
void undefinedShipping
// @ts-expect-error default values must belong to the insert type
oneOf(["open", "paid"]).default("pending")
// @ts-expect-error asynchronous factories are unsupported.
string().default(async () => "x")
// @ts-expect-error factories with required arguments are unsupported.
string().default((value: string) => value)

// @ts-expect-error Unknown application field must be rejected at the key.
void db.shopOrders.findOne({ customer: "c1" })
// @ts-expect-error A mapped ObjectId must not accept a string.
void db.shopOrders.findOne({ id: "507f1f77bcf86cd799439011" })
// @ts-expect-error A string field must not accept a number.
void db.shopOrders.findOne({ customerId: 42 })

// Collection structure diagnostics are asserted at the field or schema entry.
// @ts-expect-error Missing root ID.
collection("missing", { customerId: string() })
// @ts-expect-error Wrong root ID kind.
collection("wrong", { id: string("_id") })
// @ts-expect-error Wrong root ID remains invalid when siblings exist.
collection("wrong-with-sibling", { id: string("_id"), amount: number() })
// @ts-expect-error Duplicate root ID names.
collection("duplicate-id", { id: objectId("_id"), legacyId: objectId("_id") })
// @ts-expect-error Mapped sibling stored-name collision.
collection("mapped-collision", {
  id: objectId("_id"),
  first: string("same"),
  second: number("same"),
})
// @ts-expect-error Unmapped key collides with mapped stored name.
collection("unmapped-collision", { id: objectId("_id"), first: string("second"), second: number() })
collection("nested-unmapped-collision", {
  id: objectId("_id"),
  // @ts-expect-error An unmapped nested key collides with a mapped stored name.
  address: object({ postalCode: string("postal_code"), postal_code: string() }),
})
// @ts-expect-error Empty application field name.
collection("empty-field", { id: objectId("_id"), "": string() })
// @ts-expect-error Dotted application field name.
collection("dotted-field", { id: objectId("_id"), "a.b": string() })
// @ts-expect-error Leading dollar application field name.
collection("dollar-field", { id: objectId("_id"), $bad: string() })
// @ts-expect-error NUL application field name.
collection("nul-field", { id: objectId("_id"), ["bad\0name"]: string() })
// @ts-expect-error Empty stored field name.
collection("empty-stored", { id: objectId("_id"), bad: string("") })
// @ts-expect-error Dotted stored field name.
collection("dotted-stored", { id: objectId("_id"), bad: string("a.b") })
// @ts-expect-error Leading dollar stored field name.
collection("dollar-stored", { id: objectId("_id"), bad: string("$bad") })
// @ts-expect-error NUL stored field name.
collection("nul-stored", { id: objectId("_id"), bad: string("bad\0name") })
// @ts-expect-error Invalid stored names are rejected at the constructor.
string("bad.name")
mongoshape(nativeDb, {
  // @ts-expect-error Duplicate stored collection names.
  schema: { first: orders, second: collection("orders", { id: objectId("_id") }) },
})
// @ts-expect-error Non-definition schema value.
mongoshape(nativeDb, { schema: { bad: { name: "orders" } } })
