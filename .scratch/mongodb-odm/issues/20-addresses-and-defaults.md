# 20: Reuse addresses and apply insert defaults

**What to build:** Reuse one address definition for shipping and billing. Let checkout omit values the collection definition supplies while a full read still tells the shop whether an older order has a shipping key.

**Blocked by:** 19 (Insert and read scalar values)

**Status:** ready-for-agent

- [ ] The standard orders definition infers a required customer ID and amount on insert, with ID, status and shipping omittable. A full read requires all five keys. Status retains the open and paid literals. Shipping accepts an address or null. Changing a field changes both inferred types.
- [ ] Reuse the address with `object`. A direct read shows `shipping_address.postal_code`. A typed read restores `shipping.postalCode`. Billing keeps the postal code mapping while remaining required and non-nullable. Embedded documents receive no automatic ID. Check name collisions at every level.
- [ ] Without an explicit default, omission fails for a required non-nullable field, writes null for a required nullable field and leaves an optional field absent. Full reads require every non-optional key. Only nullable fields accept explicit null. Explicit undefined always fails.
- [ ] An omitted status becomes `open` and a supplied `paid` status wins. Optional nullable shipping with an explicit null default writes null on omission and preserves absence on older reads. Defaults do not change the full read type. Reject a `pending` status default and every modifier on the root ID.
- [ ] Accept constants and synchronous zero-argument factories matching the insert type. Check all supplied input, omissions and write concern before any factory runs. Run once per omission, prepare independent mutable values and recurse into supplied and defaulted documents. Skip absent and null parents. Neither declaration nor reading invokes a factory.
- [ ] Observe zero driver calls on invalid inputs or defaults. Invalid factory output fails in the default phase. An invalid stored postal code reports both field paths. Reject extra nested inputs and omit undeclared output keys recursively without changing storage.
