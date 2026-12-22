# 34: Project and rename pipeline fields

**What to build:** Rename a group key to `customerId` or copy an address to `destination`. Later stages can use the new names and the address keeps its inner field name mapping.

**Blocked by:** 25 (Select customer and address fields), 32 (Report qualifying paid customers)

**Status:** ready-for-agent

- [ ] `project` accepts a nonempty read-style selection on the current row. Keep selected mappings and the current ID by default when present. Support repeated projections. Once dropped, the ID stays unavailable until a group creates a key. Dropping a malformed required group key avoids validating that discarded value.
- [ ] In inclusion mode, resolve every copy against the incoming row. Sibling expressions cannot read new aliases. A reference to an existing name reads the incoming value. Retain the source only when selected or included by default.
- [ ] Use literal top-level output aliases in application and stored names. Reject invalid names, reserved `_id`, collisions and overlapping outputs in either name set, including the retained ID and accumulator names. Keeping `customerId` blocks `customer_id`. Dropping the source frees the alias. Reusing `id` after dropping the original ID creates an ordinary field.
- [ ] Copy whole arrays and currently selected documents without losing inner mappings, optionality, nullability or element types. A copied null address stays null. A missing leaf or absent or null parent omits a copied postal code. Inspect key presence and a later reference mapping `destination.postalCode` to `destination.postal_code`.
- [ ] Check exact types and completion after renaming, copying and repeated selection. A renamed customer key and total expose only a string `customerId` and numeric `total`. Require later references to work on every visible alternative. Reject invalid saved or returned arguments at construction and validate the actual final selection.
