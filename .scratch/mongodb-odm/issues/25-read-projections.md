# 25: Select customer and address fields

**What to build:** Build customer and postal code lists without exposing unrelated fields. Let a caller choose a projection at runtime and require narrowing before using a field unique to one possible result.

**Blocked by:** 21 (Store arrays of values and documents), 22 (Stream and rerun order searches)

**Status:** resolved

- [x] Both `find` and `findOne` accept an inline projection in the options alongside a session. Include with 1 or exclude with 0. Keep the ID by default and allow only the ID to differ from the mode. Reject mixed modes, overlapping paths and element selections. Select or exclude arrays whole.
- [x] Excluding the ID and selecting the customer gives exactly one string field. An amount access fails. Excluding only amount preserves all other fields. `findOne` also permits null. Check array and async row types independently.
- [x] Whole-address selection keeps declared optionality and nullability. Postal-code-only inclusion omits a missing or null parent under either shipping definition and requires a valid postal code in a returned object. Nested exclusion preserves a null parent. Verify field names in the command and result.
- [x] A function exposing complete customer-only and amount-only choices yields a union of those rows even when called with one literal. Require narrowing. Exercise both runtime choices and reject a controlled row valid only for the unchosen branch.
- [x] Reject an extra key in any branch, widened flags, a broad annotation and a computed key that erases the selection. Check saved and returned projections and their diagnostics. Preserve known fields without falling back to the full document or `any`.
- [x] Mutating a supplied projection leaves the captured query unchanged. A stored string amount is harmless to the customer list and fails when selected. Invalid inputs cause no driver operation.

## Answer

Inline projections on `find` and `findOne` preserve projection mode, field paths and runtime validation. TypeScript infers selected rows, including unions for runtime alternatives, and requires narrowing before branch-specific access. Projection inputs are copied before query capture, and invalid inputs fail before driver operations. Empty projections are rejected to avoid erasing selection. Omit the projection for a full read.

Frozen install, `pnpm check`, `pnpm build`, and `CI=true MONGODB_URI=... pnpm test` passed with 78/78 installed-consumer tests. `git diff --check 4ee5248..HEAD` passed. TypeScript consumer diagnostics and completions were also reviewed. Verified on Node 24.21.0, pnpm 12.10.1 with a temporary launcher, TypeScript 5.9.3, MongoDB driver 8.0.0, MongoDB Server 8.0.40 replica set, and Vitest 5.1.2 at `c76881d`.
