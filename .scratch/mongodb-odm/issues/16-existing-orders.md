# How can an application adopt MongoShape while older orders lack declared fields?

Status: resolved
Type: grilling
Label: wayfinder:grilling
Blocked by: 06, 07, 09, 10
Parent: [Plan the first release of a type-safe MongoDB ODM](../map.md)

## Question

What can an application safely use in the first release while older orders omit `shipping` and newer orders contain an address or explicit `null`?

Follow one application that needs to list customer IDs, change payment status and show a complete order. Compare an optional nullable address with an explicit insert default of `null` against a required nullable address. Then consider an older `amount: "45"`, which optionality cannot fix.

Decide which operations the application can use across both generations, when it must restrict the documents it accesses or use the driver directly, and what must be true before it can rely on full reads.

Keep the agreed read types and insert defaults intact. Identify what the adoption example must demonstrate without designing a migration tool.

## Depends on

- [How do insert and read documents differ?](06-document-shapes.md)
- [When should the library validate data?](07-runtime-validation.md)
- [Which read and write operations belong in the first release?](09-operation-coverage.md)
- [How should applications use the MongoDB driver alongside the library?](10-driver-integration.md)

## Answer

Adopt MongoShape one operation at a time. The shop can list customer IDs and record independently confirmed payments across both generations. It can also show an older order with no shipping information if its other fields pass validation.

### Preserve missing shipping on reads

Use the field map from [How should developers declare a collection?](08-collection-definition.md) with this one change.

```ts
shipping: object("shipping_address", address).nullable().optional().default(null)
```

The full read type includes `shipping?: { postalCode: string } | null`. The detail page can use `"shipping" in order` to distinguish a missing key from an explicit `null`. Omission on a new insert writes `shipping_address: null`. Reading or changing the status of an older order leaves an absent key absent.

Compare this with the original `object("shipping_address", address).nullable()`. It also writes `null` on omission, but its full read type requires `shipping: { postalCode: string } | null`.

Show these orders using application field names. Each has a distinct valid ObjectId. Read each order separately by ID.

| Customer | Status | Amount | Shipping | Full read with optional nullable shipping | Full read with required nullable shipping |
| --- | --- | --- | --- | --- | --- |
| `"c2"` | `"open"` | `45` | Missing | Succeeds with key absent | Fails at `shipping` |
| `"c3"` | `"open"` | `30` | `{ postalCode: "10558" }` | Succeeds with address | Succeeds with address |
| `"c1"` | `"paid"` | `65` | `null` | Succeeds with `null` | Succeeds with `null` |
| `"c1"` | `"open"` | `"45"` | `null` | Fails at `amount` | Fails at `amount` |

### Use the same orders for three operations

1. **List customers per order.** Project only `customerId`, explicitly excluding the order ID. Under either definition, `find` with `toArray()` returns `{ customerId: string }[]` with four rows, including two for `"c1"`. Accessing `row.amount` fails to compile. Use `distinct` on `customerId` for the three unique IDs as `string[]`.
2. **Record payment.** After independent confirmation, use `updateOne` by the last order's ID to set only `status` to `"paid"`. Expect one match and one modification. MongoShape checks the filter and change without fetching the order. The string amount remains. The two paid orders for `"c1"` now reproduce the incomplete total in [What is the smallest useful typed aggregation pipeline?](12-aggregation-coverage.md)
3. **Show the complete order.** A full `findOne` for that same ID rejects with a result validation error at `amount`, expected `number`, actual `string`. Selecting the amount alone also fails. Report that the order cannot be displayed through the typed read. If the shop must display the old format, use `nativeDb.collection("orders")` explicitly with stored names and validate that format in application code. MongoShape never converts the amount or retries through the driver automatically.

### When full reads can be relied on

Every successful full read checks the returned order. Where a validation failure is acceptable, try the read and handle the error. Where the shop needs predictable success, limit reads to orders known to satisfy the definition, for example by ID after a checked insert with all subsequent changes controlled. An ID alone gives no such assurance.

Filtering for a present `shipping` key excludes the first order and still admits the last. That filter, a successful customer list and a status update all leave the stored amount unchecked.

Keep shipping optional as long as absence is meaningful. Before relying on unrestricted full reads, verify that all existing orders meet the chosen definition and that every writer preserves it. To switch to required nullable shipping, every order must also have the key with a valid address or `null`. Older writers must no longer omit or remove it. Insert defaults alone cannot establish this.

## Comments

**Resolved** — The developer confirmed the optional shipping declaration, the customer list and payment update, and explicit handling of incompatible orders. The developer also confirmed when to limit full reads and when the shop can require shipping. These are acceptance scenarios for the release spec.
