# 36: Adopt MongoShape on existing orders

**What to build:** Add MongoShape to a reproducible shop using the driver. Show what operators can safely read and update while older orders still have missing addresses or malformed amounts, and when they need to check source data separately.

**Blocked by:** 25 (Select customer and address fields), 27 (Count orders and list distinct values), 29 (Update payments and other selected fields), 33 (Regroup totals and count customers)

**Status:** resolved

- [x] Run the shop’s direct calls before installation. Add only the tarball, retain one unchanged driver installation and rerun those calls alongside typed operations. Use separate bindings for required nullable shipping and optional nullable shipping with an explicit null default.
- [x] Seed distinct IDs through the driver using stored names. Use an open c2 order for 45 without shipping, an open c3 order for 30 with postal code `"10558"`, a paid c1 order for 65 with null shipping and an open c1 order with the string amount `"45"` and null shipping.
- [x] Read each ID under both bindings. Missing shipping stays absent under the optional definition and fails under the required one. An address or explicit null survives either full read on valid orders. The string amount fails under both. New orders with omitted shipping store null under both definitions.
- [x] Both customer-only lists omit IDs and contain four rows including two for c1. Distinct customers give three strings. Distinct postal codes give only `"10558"`. Check key absence for nested selection under missing or null parents. Compare a mapped customer and postal code projection with the direct driver lookup.
- [x] After independent payment confirmation, update the last order by ID. Expect one match and one modification. Verify directly that its amount remains a string. Customer-only selection succeeds. Full and amount-only reads report expected number and actual string at `amount` without repair or fallback.
- [x] Typed and direct reports both return total 65 and count two for c1. No customer qualifies at 100 and no validation error occurs. Contrast with two numeric amounts yielding 110. Explain when to use limited reads, validate a legacy format directly, verify source amounts and require shipping from all writers.

## Answer

The shop kept its driver installation and existing direct calls while adding the package tarball. Both shipping definitions write null when omitted on insert. Optional nullable shipping accepts a missing stored key, while required nullable shipping rejects it. Valid addresses and explicit null survive full reads, and both definitions reject the string amount. Limited projections return all four customer rows and the three distinct customer IDs. Nested shipping selections omit the key under missing or null parents, and the mapped lookup agrees with the direct driver result.

After independent payment confirmation, the status update matched and modified the legacy order. Its amount remained the stored string. Customer-only reads succeed, while full and amount-only reads report the number-versus-string mismatch at `amount`. Typed and direct reports both return 65 and two for c1 because aggregation counts the order and ignores its nonnumeric amount. No customer meets the 100 threshold. Two numeric amounts report 110. Verify source amounts before relying on totals, inspect legacy formats directly when needed, and keep shipping optional until every order and writer supplies a valid address or null.

Frozen install, `pnpm check`, `pnpm build`, `CI=true pnpm test` with 172 of 172 tests, and `git diff --check 05d9a6d..HEAD` passed. Three focused adoption tests passed. Verification used Node 24.21.0, pnpm 12.10.1 through a temporary launcher, driver 8.0.0, Vitest 5.1.2 and a disposable MongoDB Server 8.0.40 replica set.
