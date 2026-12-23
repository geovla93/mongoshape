# 34: Project and rename pipeline fields

**What to build:** Rename a group key to `customerId` or copy an address to `destination`. Later stages can use the new names and the address keeps its inner field name mapping.

**Blocked by:** 25 (Select customer and address fields), 32 (Report qualifying paid customers)

**Status:** resolved

- [x] `project` accepts a nonempty read-style selection on the current row. Keep selected mappings and the current ID by default when present. Support repeated projections. Once dropped, the ID stays unavailable until a group creates a key. Dropping a malformed required group key avoids validating that discarded value.
- [x] In inclusion mode, resolve every copy against the incoming row. Sibling expressions cannot read new aliases. A reference to an existing name reads the incoming value. Retain the source only when selected or included by default.
- [x] Use literal top-level output aliases in application and stored names. Reject invalid names, reserved `_id`, collisions and overlapping outputs in either name set, including the retained ID and accumulator names. Keeping `customerId` blocks `customer_id`. Dropping the source frees the alias. Reusing `id` after dropping the original ID creates an ordinary field.
- [x] Copy whole arrays and currently selected documents without losing inner mappings, optionality, nullability or element types. A copied null address stays null. A missing leaf or absent or null parent omits a copied postal code. Inspect key presence and a later reference mapping `destination.postalCode` to `destination.postal_code`.
- [x] Check exact types and completion after renaming, copying and repeated selection. A renamed customer key and total expose only a string `customerId` and numeric `total`. Require later references to work on every visible alternative. Reject invalid saved or returned arguments at construction and validate the actual final selection.

## Answer

Pipeline projections support repeated read-style selection and copying from the incoming row. They preserve field mappings and optionality, use literal aliases, reject invalid or overlapping outputs, and validate the final selected result. Renamed and copied fields remain available to later stages with exact inferred types. A dropped ID stays unavailable until a group creates a new key.

Frozen install, `pnpm check`, `pnpm build`, `CI=true pnpm test` with all 160 tests, and `git diff --check 0f0571d..HEAD` passed. Tests used the installed package tarball and a disposable MongoDB Server 8.0.40 replica set. Verification used Node 24.21.0, pnpm 12.10.1, TypeScript 5.9.3 and Vitest 5.1.2.
