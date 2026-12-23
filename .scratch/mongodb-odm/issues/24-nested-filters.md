# 24: Search nested fields and arrays

**What to build:** Search by an address field or scalar array element using application field paths. Distinguish missing keys from null values and distinguish a null array from a null element.

**Blocked by:** 21 (Store arrays of values and documents), 23 (Reuse scalar filters)

**Status:** resolved

- [x] Inspect a postal code search against the driver. `shipping.postalCode` resolves once to `shipping_address.postal_code`. Reject stored or mixed spellings and any path that crosses an array, including numeric indexes.
- [x] `$exists` works on any declared path and counts a present null as present. For nullable scalars and embedded documents, equality to null includes missing keys and `$ne` against null requires a present non-null value. Reject null comparisons on non-nullable fields.
- [x] `$hasValue` with literal true requires a present non-null embedded document, including an optional non-nullable parent. `$isNull` with literal true matches only the field’s own stored null on nullable fields.
- [x] Seed missing tags, null, an empty array and an array containing null. An absence test, `$isNull` and `$contains` with null each select only the corresponding order. The empty array matches none of those tests.
- [x] Allow `$contains` for a scalar element of the declared type, including null only for nullable elements. Reject whole-document comparisons, element paths and compound element conditions in TypeScript and at runtime before any driver call. Exercise saved and returned filters as well as inline ones.

## Answer

Nested field paths and scalar-array filters follow the declared application paths and nullability rules. Invalid paths and element conditions fail type and runtime checks before driver calls. All five acceptance items passed. Frozen install, `pnpm check`, `pnpm build`, 74/74 installed consumer tests against an isolated replica set, and `git diff --check main..HEAD` passed at `9b7d514`. Verified versions: Node 24.21.0, pnpm 12.10.1 (temporary launcher shim), TypeScript 5.9.3, MongoDB driver 8.0.0, MongoDB Server 8.0.40 and Vitest 5.1.2.
