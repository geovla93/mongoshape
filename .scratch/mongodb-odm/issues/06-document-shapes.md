# How do insert and read documents differ?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 01, 02, 03, 05
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

What does a single collection definition need to express for a new order and a stored order to have the right types?

Work through generated and caller-supplied IDs, defaults, required fields, absent versus null values, nested documents, arrays and BSON values. Decide which distinctions the release must preserve and where a field can be omitted, supplied or changed.

With exact optional properties enabled, compare omitting `shipping`, supplying `shipping: undefined` and supplying `shipping: null`. Which of these inputs may the collection definition allow? Check that identifiers and other BSON values work with both supported driver majors.

## Depends on

- [What must type safety guarantee?](01-type-safety.md)
- [Where do the MongoDB driver's types stop?](02-driver-types.md)
- [How do Drizzle and Mongoose infer different operation types?](03-inference-patterns.md)
- [Which environments must the npm package support?](05-compatibility.md)

## Answer

Infer both shapes from one collection definition. Fields are required and non-nullable by default. Allow missing keys and `null` values independently, by explicit opt-in. On insert, callers can also omit the generated identifier and fields with insert defaults.

### Orders

| Field | Insert | Full read |
| --- | --- | --- |
| `_id` | Supply an `ObjectId` or omit it for generation | `ObjectId` |
| `customerId` | Required string | `string` |
| `amount` | Required number | `number` |
| `status` | Supply `"paid"` or `"open"`, or omit for `"open"` | `"paid" \| "open"` |
| `shipping` | Supply an address or `null`, or omit for `null` | `{ postalCode: string } \| null` |

For example, inserting `{ customerId: "c1", amount: 45 }` produces an order with a fresh `_id`, `status: "open"` and `shipping: null`. Supplying `status: "paid"` overrides the default. The inferred status on a subsequent full read includes both choices.

### Missing keys and null values

The running example uses required, nullable shipping. An application adopting an existing collection can choose a different rule. These are inferred shapes for `Address = { postalCode: string }` with no explicit insert default.

| Full read | Omit on insert | Supply `null` | Validated full read of a missing key |
| --- | --- | --- | --- |
| `shipping: Address` | Reject | Reject | Reject |
| `shipping: Address \| null` | Write `null` | Accept | Reject |
| `shipping?: Address` | Leave absent | Reject | Accept |
| `shipping?: Address \| null` | Leave absent | Accept | Accept |

With [exact optional properties](05-compatibility.md), all four reject explicit `shipping: undefined`. Reading an absent property yields `undefined`. For the last row, checking `"shipping" in order` narrows the value to `Address | null`. A projection excluding `shipping` exposes no such property. For checks on returned documents, see [When should the library validate data?](07-runtime-validation.md).

An explicit insert default takes precedence over the omission rules in the table. For example, declaring `shipping` optional and nullable with a default of `null` writes `null` for new orders while accepting older orders missing the key. The full read type stays optional. An explicit `null` overrides a default only on a nullable field.

### Identifiers and changes

- Accept only `ObjectId` for a collection's root `_id`. Preserve a supplied ID or generate a fresh one from the application's driver. Leave the caller's input untouched. Embedded documents get no automatic ID. A group key named `_id` takes its type from the grouping expression.
- Only the root `_id` is immutable in typed writes. A partial update leaves omitted fields unchanged. Allow changing `status`. Setting a field to `null` requires nullability. Explicit removal requires optionality, even if the field has an insert default. Reject `undefined` as a value or removal instruction.
- Replacing an embedded document requires its stored shape, including all required fields. [Which read and write operations belong in the first release?](09-operation-coverage.md) will settle operator coverage.

### Insert defaults and nested values

- Only required nullable fields have an implicit insert default of `null`. Reads and updates never apply insert defaults.
- Allow constants and synchronous zero-argument functions such as `() => new Date()`. Evaluate a function once per omission and require a result matching the field's insert type. Prepare fresh mutable values for each insert.
- Apply the same rules recursively to reusable embedded documents, including those supplied as defaults or array elements. A default address with only `postalCode` is valid if all other required fields have defaults. Apply those defaults when preparing the address. Skip child defaults when the parent is absent or `null`.
- Declare array and element nullability independently. `Item[] | null` allows a null array. `(Item | null)[]` allows null elements. Both allow `[]`. Exclude sparse holes and `undefined` elements. An explicit array default such as `[]` applies only on omission.

### Field types

Support strings, literal string choices, numbers, booleans, `Date` and the application's own `ObjectId`, `Decimal128`, `Binary` and `UUID` under standard driver decoding. Defer numeric wrappers with changing representations. A stored value decoded as a `Long` does not satisfy `amount: number`. [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md) will settle how to type a computed total.

## Comments

**Resolved** — The developer confirmed the ID, default, array, update and BSON rules. To support existing collections, the developer chose optional fields alongside nullable fields. MongoDB [distinguishes a missing key from a present key containing null](https://www.mongodb.com/docs/manual/reference/operator/query/exists/). Preserving that distinction lets an application adopt the definition without backfilling every older document. The developer confirmed that omission preserves absence on optional fields unless explicitly defaulted and that only optional fields may be removed.

**Driver checks** — Ran isolated checks on Node 24.21.0 with TypeScript 5.9.3, `NodeNext` and the [required compiler options](05-compatibility.md). Each test application used its own driver.

| Driver | Bundled BSON | Checks passed |
| --- | --- | --- |
| 7.6.0 | 7.4.0 | Type declarations, ID preparation and BSON round trips |
| 8.0.0 | 8.0.0 | Type declarations, ID preparation and BSON round trips |

Both drivers generated distinct IDs for two new documents and preserved a supplied `ObjectId`. The driver's default ID preparation modifies its input in [7.6.0](https://github.com/mongodb/node-mongodb-native/blob/v7.6.0/src/utils.ts#L1300-L1318) and [8.0.0](https://github.com/mongodb/node-mongodb-native/blob/v8.0.0/src/utils.ts#L1387-L1405).

With each collection's default BSON settings, `Date`, `ObjectId`, `Decimal128`, `Binary` and `UUID` retained their types. A `Long` holding 42 decoded to a number, while one holding 9007199254740993 remained a `Long`. An explicit `undefined` became `null` during serialization, as described in the [driver guide](https://www.mongodb.com/docs/drivers/node/current/data-formats/bson/undefined-values/).

Handwritten example types accepted an omitted address on insert and rejected explicit `undefined` and a numeric postal code. A full document missing `shipping` failed the required nullable example and passed the optional one. Both BSON round trips preserved an absent key. The checks exercised the drivers and TypeScript only. No live database or MongoShape implementation was involved.
