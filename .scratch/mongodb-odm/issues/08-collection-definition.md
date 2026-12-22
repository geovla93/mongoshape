# How should developers declare a collection?

Status: resolved
Type: prototype
Label: wayfinder:prototype
Blocked by: 03, 05, 06, 07
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

Which declaration makes the agreed insert, read and validation rules easiest to express and understand?

Compare small TypeScript examples for the same orders collection. Show inferred types, editor feedback on an invalid declaration, reuse of a nested address and how runtime checks relate to the definition. Ask the developer to judge the trade-offs before choosing a public API.

Where does an application validate an `unknown` request body? Show the inferred insert input and how it differs from a document after insertion.

## Depends on

- [How do Drizzle and Mongoose infer different operation types?](03-inference-patterns.md)
- [Which environments must the npm package support?](05-compatibility.md)
- [How do insert and read documents differ?](06-document-shapes.md)
- [When should the library validate data?](07-runtime-validation.md)

## Answer

Use named imports from `mongoshape`. Pass the collection name and a plain field map to `collection`. Chain modifiers on the field constructors. The key in the map is the application name. To use a different stored name, pass it as the first argument to the constructor.

```ts
import {
  collection, objectId, string, number, oneOf, object,
  type InferCollectionInput, type InferCollectionSelect
} from "mongoshape"

const address = { postalCode: string("postal_code") }

const orders = collection("orders", {
  id: objectId("_id"),
  customerId: string("customer_id"),
  amount: number(),
  status: oneOf(["open", "paid"]).default("open"),
  shipping: object("shipping_address", address).nullable()
})

const customers = collection("customers", {
  id: objectId("_id"),
  billing: object(address)
})

type NewOrder = InferCollectionInput<typeof orders>
type Order = InferCollectionSelect<typeof orders>
```

### What TypeScript infers

Both helpers describe application documents. `InferCollectionSelect` describes a full read. A projection or aggregation derives its result from the operation.

| Application field | Stored field | `NewOrder` | `Order` |
| --- | --- | --- | --- |
| `id` | `_id` | `id?: ObjectId` | `id: ObjectId` |
| `customerId` | `customer_id` | `customerId: string` | `customerId: string` |
| `amount` | `amount` | `amount: number` | `amount: number` |
| `status` | `status` | `status?: "open" \| "paid"` | `status: "open" \| "paid"` |
| `shipping` | `shipping_address` | `shipping?: { postalCode: string } \| null` | `shipping: { postalCode: string } \| null` |

For a paid order, `shipping: { postalCode: "10558" }` becomes `shipping_address: { postal_code: "10558" }` in storage. A full read restores the application names. Reusing the address in `billing` preserves the postal code mapping without making billing nullable.

### Constructors and modifiers

- Import `string`, `number`, `boolean`, `date`, `objectId`, `decimal128`, `binary` and `uuid` individually as needed. BSON values come from the application's driver.
- Use `oneOf(["open", "paid"])` for literal string choices, `object(address)` for an embedded document and `array(object(address))` for an array of addresses. The optional stored name comes first, as in `oneOf("payment_status", ["open", "paid"])` or `array("line_items", object(item))` for a reusable item field map.
- Fields start required and non-nullable. Chain `.optional()` to allow a missing key, `.nullable()` to allow null and `.default(valueOrFactory)` for an insert default. For example, `date().default(() => new Date())` runs the factory once per omission on insert. `array(string().nullable())` allows null elements. `array(string()).nullable()` allows a null array.
- A required nullable field implicitly defaults to null on insert. `object(address).nullable().optional()` preserves omission, while adding `.default(null)` writes null for new documents and still allows an older document to lack the key. See [How do insert and read documents differ?](06-document-shapes.md).

### Definition errors

Require exactly one root field stored as `_id`. Both `id: objectId("_id")` and `_id: objectId()` work. Preserve an ID supplied on insert or generate one on omission. The root ID remains immutable. An ordinary `ownerId: objectId()` is required on insert. Embedded documents have no automatic ID.

Reject these structural errors in TypeScript when visible and when constructing the definition at runtime, before any database operation.

- A missing root ID, a root ID of another type, or `.optional()`, `.nullable()` or `.default()` on the root ID.
- Sibling fields with the same stored name, including a mapping that collides with an unmapped key. For example, `buyer: string("customer_id")` and `customer_id: string()` cannot coexist in the same field map.

The editor must reject `oneOf(["open", "paid"]).default("pending")` at `"pending"`. A default must match the field's insert type or be a synchronous zero-argument factory returning that type. Do not execute factories while declaring fields. Check their results when applying defaults.

### From request to insert

The application validates or narrows an `unknown` request body to `NewOrder`. The type helper performs no runtime check. MongoShape exposes no separate request-body validator and rejects an unvalidated `unknown` in a typed insert.

For `{ customerId: "c1", amount: 45 }`, MongoShape checks the input, prepares a fresh document with a generated ObjectId, `status: "open"` and `shipping: null`, and validates it before writing. The supplied input stays unchanged. An explicit `shipping: undefined` fails before defaults or serialization. See [When should the library validate data?](07-runtime-validation.md).

## Comments

**Initial comparison** — [Compare chained methods and field options](file:///private/tmp/mongoshape-collection.3Bfqabpp/.scratch/mongodb-odm/prototypes/collection-definition.prototype.html). This earlier prototype predates the changes to field names and request validation.

```sh
git show prototype/collection-definition:.scratch/mongodb-odm/prototypes/collection-definition.prototype.html > /tmp/collection-definition.prototype.html
```

Both declaration sketches compiled with TypeScript 5.9.3 under the [agreed compiler settings](05-compatibility.md) for all five shipping configurations. Changing the status default to `"pending"` put the error on the method argument (TS2345) or the options property (TS2322). Each example can be downloaded from the demo for inspection in an editor.

The first walkthroughs simulate checking an unknown request, preparing an insert and reading an older order. They use in-memory examples.

**First round** — The developer chose chained methods such as `f.oneOf(["open", "paid"]).default("open")` and reusable field maps such as `const address = { postalCode: f.string() }` used through `f.object(address)`. Require an explicit ObjectId declaration. Support field name mapping for any field, including application `id` stored as `_id`.

The developer proposed `InferCollectionInput<typeof orders>` for insert input and `InferCollectionSelect<typeof orders>` for a full read, and questioned the need for `orders.checkInsertInput(body)`.

**Second round** — Pass the stored name to the constructor. Both `id: f.objectId("_id")` and `_id: f.objectId()` explicitly declare the root ID. Identify it by its stored name. Preserve generation on omission and immutability. Other ObjectId fields and embedded documents have no special behavior.

The application handles unknown request bodies. The developer confirmed removing the separate request check from [When should the library validate data?](07-runtime-validation.md). A typed insert still validates its input before applying defaults.

**Resolved** — The developer chose named imports for every constructor, the stored name first when supplied, and chained modifiers. Invalid root IDs and duplicate stored names must fail both in TypeScript when visible and at definition time.

[Explore the selected declaration and field name mapping](file:///private/tmp/mongoshape-collection.3Bfqabpp/.scratch/mongodb-odm/prototypes/mapped-fields.prototype.html). The demo runs offline. To recover it from the local prototype branch, run this from the repository root and open the resulting file.

```sh
git show prototype/collection-definition:.scratch/mongodb-odm/prototypes/mapped-fields.prototype.html > /tmp/mapped-fields.prototype.html
```

The TypeScript 5.9.3 declaration sketch compiled with both ID spellings and all five shipping configurations. It rejected invalid root IDs, duplicate stored names and the invalid status default. Browser walkthroughs covered field name mapping, supplied and generated IDs, insert defaults, older documents and invalid inputs. Runtime behavior was simulated in memory without a MongoDB server or package implementation.
