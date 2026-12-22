# 24: Search nested fields and arrays

**What to build:** Search by an address field or scalar array element using application field paths. Distinguish missing keys from null values and distinguish a null array from a null element.

**Blocked by:** 21 (Store arrays of values and documents), 23 (Reuse scalar filters)

**Status:** ready-for-agent

- [ ] Inspect a postal code search against the driver. `shipping.postalCode` resolves once to `shipping_address.postal_code`. Reject stored or mixed spellings and any path that crosses an array, including numeric indexes.
- [ ] `$exists` works on any declared path and counts a present null as present. For nullable scalars and embedded documents, equality to null includes missing keys and `$ne` against null requires a present non-null value. Reject null comparisons on non-nullable fields.
- [ ] `$hasValue` with literal true requires a present non-null embedded document, including an optional non-nullable parent. `$isNull` with literal true matches only the field’s own stored null on nullable fields.
- [ ] Seed missing tags, null, an empty array and an array containing null. An absence test, `$isNull` and `$contains` with null each select only the corresponding order. The empty array matches none of those tests.
- [ ] Allow `$contains` for a scalar element of the declared type, including null only for nullable elements. Reject whole-document comparisons, element paths and compound element conditions in TypeScript and at runtime before any driver call. Exercise saved and returned filters as well as inline ones.
