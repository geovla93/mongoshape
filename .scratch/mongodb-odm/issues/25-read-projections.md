# 25: Select customer and address fields

**What to build:** Build customer and postal code lists without exposing unrelated fields. Let a caller choose a projection at runtime and require narrowing before using a field unique to one possible result.

**Blocked by:** 21 (Store arrays of values and documents), 22 (Stream and rerun order searches)

**Status:** ready-for-agent

- [ ] Both `find` and `findOne` accept an inline projection in the options alongside a session. Include with 1 or exclude with 0. Keep the ID by default and allow only the ID to differ from the mode. Reject mixed modes, overlapping paths and element selections. Select or exclude arrays whole.
- [ ] Excluding the ID and selecting the customer gives exactly one string field. An amount access fails. Excluding only amount preserves all other fields. `findOne` also permits null. Check array and async row types independently.
- [ ] Whole-address selection keeps declared optionality and nullability. Postal-code-only inclusion omits a missing or null parent under either shipping definition and requires a valid postal code in a returned object. Nested exclusion preserves a null parent. Verify field names in the command and result.
- [ ] A function exposing complete customer-only and amount-only choices yields a union of those rows even when called with one literal. Require narrowing. Exercise both runtime choices and reject a controlled row valid only for the unchosen branch.
- [ ] Reject an extra key in any branch, widened flags, a broad annotation and a computed key that erases the selection. Check saved and returned projections and their diagnostics. Preserve known fields without falling back to the full document or `any`.
- [ ] Mutating a supplied projection leaves the captured query unchanged. A stored string amount is harmless to the customer list and fails when selected. Invalid inputs cause no driver operation.
